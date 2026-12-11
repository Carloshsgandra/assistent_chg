package br.com.chg.assistente.decisions;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import br.com.chg.assistente.decisions.DecisionDtos.DecisionRequest;
import br.com.chg.assistente.decisions.DecisionDtos.DecisionResponse;
import br.com.chg.assistente.decisions.DecisionDtos.Status;
import br.com.chg.assistente.goals.GoalService;
import br.com.chg.assistente.shared.web.ApiException;
import br.com.chg.assistente.users.UserService;

@Service
public class DecisionService {

	private final DecisionRepository decisions;
	private final GoalService goals;
	private final UserService users;

	DecisionService(DecisionRepository decisions, GoalService goals, UserService users) {
		this.decisions = decisions;
		this.goals = goals;
		this.users = users;
	}

	/** Revisões vencidas primeiro, depois em aberto, decididas e revisadas. */
	@Transactional(readOnly = true)
	public List<DecisionResponse> list(UUID userId, Status status) {
		LocalDate today = users.today(userId);
		return decisions.findByUserIdOrderByCreatedAtDesc(userId)
			.stream()
			.filter(d -> status == null || d.getStatus() == status)
			.map(d -> d.toResponse(today))
			.sorted((a, b) -> Integer.compare(rank(a), rank(b)))
			.toList();
	}

	@Transactional
	public DecisionResponse create(UUID userId, DecisionRequest request) {
		LocalDate decided = validate(userId, request, null);
		return decisions.save(new Decision(userId, request, decided)).toResponse(users.today(userId));
	}

	@Transactional
	public DecisionResponse update(UUID userId, UUID id, DecisionRequest request) {
		Decision d = require(userId, id);
		d.apply(request, validate(userId, request, d));
		return d.toResponse(users.today(userId));
	}

	@Transactional
	public void delete(UUID userId, UUID id) {
		decisions.delete(require(userId, id));
	}

	/** Devolve a data da decisão: a informada, a já registrada ou hoje quando passa a "decidida". */
	private LocalDate validate(UUID userId, DecisionRequest r, Decision current) {
		if (r.goalId() != null) {
			goals.requireExists(userId, r.goalId());
		}
		if (r.status() == Status.OPEN) {
			if (r.outcome() != null && !r.outcome().isBlank()) {
				throw ApiException.badRequest("OUTCOME_BEFORE_DECISION",
						"Registre o resultado depois de tomar a decisão.");
			}
			return null;
		}
		if (r.decision() == null || r.decision().isBlank()) {
			throw ApiException.badRequest("DECISION_REQUIRED", "Descreva o que foi decidido.");
		}
		if (r.status() == Status.REVIEWED && (r.outcome() == null || r.outcome().isBlank())) {
			throw ApiException.badRequest("OUTCOME_REQUIRED", "Para revisar, registre o que aconteceu de fato.");
		}
		LocalDate today = users.today(userId);
		LocalDate decided = r.decidedOn() != null ? r.decidedOn()
				: current != null && current.getDecidedOn() != null ? current.getDecidedOn() : today;
		if (decided.isAfter(today)) {
			throw ApiException.badRequest("FUTURE_DATE", "A data da decisão não pode ser futura.");
		}
		if (r.reviewDate() != null && r.reviewDate().isBefore(decided)) {
			throw ApiException.badRequest("REVIEW_BEFORE_DECISION", "A revisão deve ser depois da decisão.");
		}
		return decided;
	}

	private static int rank(DecisionResponse d) {
		if (d.reviewDue()) {
			return 0;
		}
		return switch (d.status()) {
			case OPEN -> 1;
			case DECIDED -> 2;
			case REVIEWED -> 3;
		};
	}

	private Decision require(UUID userId, UUID id) {
		return decisions.findByIdAndUserId(id, userId)
			.orElseThrow(() -> ApiException.notFound("DECISION_NOT_FOUND", "Decisão não encontrada."));
	}
}
