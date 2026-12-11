package br.com.chg.assistente.finance;

import java.math.BigDecimal;
import java.math.MathContext;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import br.com.chg.assistente.finance.FinanceDtos.DebtPaymentRequest;
import br.com.chg.assistente.finance.FinanceDtos.DebtRequest;
import br.com.chg.assistente.finance.FinanceDtos.DebtResponse;
import br.com.chg.assistente.shared.web.ApiException;
import br.com.chg.assistente.users.UserService;

@Service
public class DebtService {

	/** Limite da simulação: além disso a estimativa deixa de ser útil. */
	static final int MAX_MONTHS = 600;

	private final DebtRepository debts;
	private final TransactionRepository transactions;
	private final CategoryService categories;
	private final UserService users;

	DebtService(DebtRepository debts, TransactionRepository transactions, CategoryService categories,
			UserService users) {
		this.debts = debts;
		this.transactions = transactions;
		this.categories = categories;
		this.users = users;
	}

	@Transactional(readOnly = true)
	public List<DebtResponse> list(UUID userId) {
		return debts.findByUserIdOrderByCreatedAtAsc(userId).stream().map(d -> toResponse(userId, d)).toList();
	}

	@Transactional
	public DebtResponse create(UUID userId, DebtRequest request) {
		validate(request);
		return toResponse(userId, debts.save(new Debt(userId, request)));
	}

	@Transactional
	public DebtResponse update(UUID userId, UUID id, DebtRequest request) {
		validate(request);
		Debt d = require(userId, id);
		d.apply(request);
		return toResponse(userId, d);
	}

	/** Os pagamentos já lançados continuam no histórico financeiro, sem vínculo. */
	@Transactional
	public void delete(UUID userId, UUID id) {
		debts.delete(require(userId, id));
	}

	/** Registra um pagamento: cria a despesa paga correspondente e abate o saldo. */
	@Transactional
	public DebtResponse pay(UUID userId, UUID id, DebtPaymentRequest request) {
		Debt d = require(userId, id);
		LocalDate today = users.today(userId);
		LocalDate date = request.date() == null ? today : request.date();
		if (date.isAfter(today)) {
			throw ApiException.badRequest("FUTURE_DATE", "O pagamento não pode ter data futura.");
		}
		if (d.getBalance().signum() == 0) {
			throw ApiException.conflict("DEBT_PAID", "Esta dívida já está quitada.");
		}
		transactions.save(Transaction.debtPayment(userId, d.getId(), d.getCreditor(), request.amount(), date));
		d.registerPayment(request.amount());
		return toResponse(userId, d);
	}

	private static void validate(DebtRequest r) {
		if (r.balance() != null && r.balance().compareTo(r.originalAmount()) > 0) {
			// Permitido: juros podem fazer o saldo passar do original. Só bloqueia valores absurdos.
			if (r.balance().compareTo(r.originalAmount().multiply(BigDecimal.valueOf(100))) > 0) {
				throw ApiException.badRequest("INVALID_BALANCE", "Saldo incompatível com o valor original.");
			}
		}
	}

	private Debt require(UUID userId, UUID id) {
		return debts.findByIdAndUserId(id, userId)
			.orElseThrow(() -> ApiException.notFound("DEBT_NOT_FOUND", "Dívida não encontrada."));
	}

	private DebtResponse toResponse(UUID userId, Debt d) {
		Map<UUID, Category> cats = categories.byId(userId);
		LocalDate today = users.today(userId);
		var payments = transactions.findByUserIdAndDebtIdOrderByDueDateDesc(userId, d.getId())
			.stream()
			.map(t -> TransactionService.toResponse(t, cats, today))
			.toList();
		BigDecimal paid = d.getOriginalAmount().subtract(d.getBalance()).max(BigDecimal.ZERO);
		int percent = paid.multiply(BigDecimal.valueOf(100))
			.divide(d.getOriginalAmount(), 0, RoundingMode.DOWN)
			.min(BigDecimal.valueOf(100))
			.intValue();
		Payoff payoff = payoff(d.getBalance(), d.getMonthlyInterestRate(), d.getMinimumPayment());
		return new DebtResponse(d.getId(), d.getCreditor(), d.getDescription(), d.getOriginalAmount(), d.getBalance(),
				d.getMonthlyInterestRate(), d.getMinimumPayment(), d.getDueDay(), percent, payoff.months(),
				payoff.never(), payments);
	}

	record Payoff(Integer months, boolean never) {
	}

	/**
	 * Simula mês a mês: saldo cresce pelos juros e cai pelo pagamento. Sem taxa informada, considera juros zero.
	 */
	static Payoff payoff(BigDecimal balance, BigDecimal monthlyRatePercent, BigDecimal payment) {
		if (balance.signum() == 0) {
			return new Payoff(0, false);
		}
		if (payment == null) {
			return new Payoff(null, false);
		}
		BigDecimal rate = monthlyRatePercent == null ? BigDecimal.ZERO
				: monthlyRatePercent.divide(BigDecimal.valueOf(100), MathContext.DECIMAL64);
		BigDecimal b = balance;
		if (b.multiply(rate).compareTo(payment) >= 0) {
			return new Payoff(null, true);
		}
		for (int m = 1; m <= MAX_MONTHS; m++) {
			b = b.add(b.multiply(rate)).subtract(payment);
			if (b.signum() <= 0) {
				return new Payoff(m, false);
			}
		}
		return new Payoff(null, false);
	}
}
