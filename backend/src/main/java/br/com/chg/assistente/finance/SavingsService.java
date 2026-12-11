package br.com.chg.assistente.finance;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import br.com.chg.assistente.finance.FinanceDtos.MoveRequest;
import br.com.chg.assistente.finance.FinanceDtos.MoveResponse;
import br.com.chg.assistente.finance.FinanceDtos.SavingsRequest;
import br.com.chg.assistente.finance.FinanceDtos.SavingsResponse;
import br.com.chg.assistente.goals.GoalService;
import br.com.chg.assistente.shared.domain.Texts;
import br.com.chg.assistente.shared.web.ApiException;
import br.com.chg.assistente.users.UserService;

@Service
public class SavingsService {

	private final SavingsRepository savings;
	private final SavingsMoveRepository moves;
	private final GoalService goals;
	private final UserService users;

	SavingsService(SavingsRepository savings, SavingsMoveRepository moves, GoalService goals, UserService users) {
		this.savings = savings;
		this.moves = moves;
		this.goals = goals;
		this.users = users;
	}

	@Transactional(readOnly = true)
	public List<SavingsResponse> list(UUID userId) {
		List<Savings> list = savings.findByUserIdOrderByCreatedAtAsc(userId);
		if (list.isEmpty()) {
			return List.of();
		}
		Map<UUID, List<SavingsMove>> byBox = moves
			.findBySavingsIdInOrderByDayDescCreatedAtDesc(list.stream().map(Savings::getId).toList())
			.stream()
			.collect(Collectors.groupingBy(SavingsMove::getSavingsId));
		LocalDate today = users.today(userId);
		return list.stream().map(s -> toResponse(s, byBox.getOrDefault(s.getId(), List.of()), today)).toList();
	}

	@Transactional
	public SavingsResponse create(UUID userId, SavingsRequest request) {
		validate(userId, request);
		Savings s = savings.save(new Savings(userId, request));
		return toResponse(s, List.of(), users.today(userId));
	}

	@Transactional
	public SavingsResponse update(UUID userId, UUID id, SavingsRequest request) {
		validate(userId, request);
		Savings s = require(userId, id);
		s.apply(request);
		return find(userId, s);
	}

	@Transactional
	public void delete(UUID userId, UUID id) {
		savings.delete(require(userId, id));
	}

	/** Depósito (positivo) ou retirada (negativo); a retirada não pode deixar o saldo negativo. */
	@Transactional
	public SavingsResponse move(UUID userId, UUID id, MoveRequest request) {
		Savings s = require(userId, id);
		if (request.amount().signum() == 0) {
			throw ApiException.badRequest("ZERO_AMOUNT", "Informe um valor diferente de zero.");
		}
		LocalDate today = users.today(userId);
		LocalDate date = request.date() == null ? today : request.date();
		if (date.isAfter(today)) {
			throw ApiException.badRequest("FUTURE_DATE", "A movimentação não pode ter data futura.");
		}
		BigDecimal balance = balance(moves.findBySavingsIdInOrderByDayDescCreatedAtDesc(List.of(id)));
		if (balance.add(request.amount()).signum() < 0) {
			throw ApiException.badRequest("INSUFFICIENT_BALANCE", "A retirada é maior que o saldo da caixinha.");
		}
		moves.save(new SavingsMove(id, date, request.amount(), Texts.clean(request.note())));
		return find(userId, s);
	}

	@Transactional
	public SavingsResponse deleteMove(UUID userId, UUID id, UUID moveId) {
		Savings s = require(userId, id);
		SavingsMove m = moves.findByIdAndSavingsId(moveId, id)
			.orElseThrow(() -> ApiException.notFound("MOVE_NOT_FOUND", "Movimentação não encontrada."));
		BigDecimal balance = balance(moves.findBySavingsIdInOrderByDayDescCreatedAtDesc(List.of(id)));
		if (balance.subtract(m.getAmount()).signum() < 0) {
			throw ApiException.conflict("INSUFFICIENT_BALANCE",
					"Excluir este depósito deixaria o saldo negativo. Exclua antes as retiradas.");
		}
		moves.delete(m);
		return find(userId, s);
	}

	@Transactional(readOnly = true)
	public BigDecimal totalBalance(UUID userId) {
		return list(userId).stream()
			.filter(s -> !s.archived())
			.map(SavingsResponse::balance)
			.reduce(BigDecimal.ZERO, BigDecimal::add);
	}

	private void validate(UUID userId, SavingsRequest r) {
		if (r.goalId() != null) {
			goals.requireExists(userId, r.goalId());
		}
	}

	private Savings require(UUID userId, UUID id) {
		return savings.findByIdAndUserId(id, userId)
			.orElseThrow(() -> ApiException.notFound("SAVINGS_NOT_FOUND", "Caixinha não encontrada."));
	}

	private SavingsResponse find(UUID userId, Savings s) {
		savings.flush();
		return toResponse(s, moves.findBySavingsIdInOrderByDayDescCreatedAtDesc(List.of(s.getId())),
				users.today(userId));
	}

	private static BigDecimal balance(List<SavingsMove> list) {
		return list.stream().map(SavingsMove::getAmount).reduce(BigDecimal.ZERO, BigDecimal::add);
	}

	static SavingsResponse toResponse(Savings s, List<SavingsMove> list, LocalDate today) {
		BigDecimal balance = balance(list);
		BigDecimal target = s.getTargetAmount();
		Integer progress = null;
		BigDecimal remaining = null;
		Integer monthsLeft = null;
		BigDecimal suggested = null;
		if (target != null) {
			progress = balance.multiply(BigDecimal.valueOf(100))
				.divide(target, 0, RoundingMode.DOWN)
				.max(BigDecimal.ZERO)
				.min(BigDecimal.valueOf(100))
				.intValue();
			remaining = target.subtract(balance).max(BigDecimal.ZERO);
			if (s.getTargetDate() != null) {
				long months = ChronoUnit.MONTHS.between(YearMonth.from(today), YearMonth.from(s.getTargetDate())) + 1;
				monthsLeft = (int) Math.max(0, months);
				if (monthsLeft > 0 && remaining.signum() > 0) {
					suggested = remaining.divide(BigDecimal.valueOf(monthsLeft), 2, RoundingMode.UP);
				}
			}
		}
		var moveResponses = list.stream()
			.map(m -> new MoveResponse(m.getId(), m.getDay(), m.getAmount(), m.getNote()))
			.toList();
		return new SavingsResponse(s.getId(), s.getName(), s.getKind(), target, s.getTargetDate(), s.getGoalId(),
				s.isArchived(), s.getNotes(), balance, progress, remaining, monthsLeft, suggested, moveResponses);
	}
}
