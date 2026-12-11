package br.com.chg.assistente.decisions;

import java.time.LocalDate;
import java.util.UUID;

import br.com.chg.assistente.decisions.DecisionDtos.DecisionRequest;
import br.com.chg.assistente.decisions.DecisionDtos.DecisionResponse;
import br.com.chg.assistente.decisions.DecisionDtos.Status;
import br.com.chg.assistente.shared.domain.OwnedEntity;
import br.com.chg.assistente.shared.domain.Texts;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;

/** Registro de uma decisão importante: contexto, alternativas, escolha e revisão posterior. */
@Entity
@Table(name = "decisions")
public class Decision extends OwnedEntity {

	@Column(nullable = false, length = 160)
	private String title;

	private String context;

	private String problem;

	private String alternatives;

	private String decision;

	private String justification;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 8)
	private Status status;

	@Column(name = "decided_on")
	private LocalDate decidedOn;

	@Column(name = "review_date")
	private LocalDate reviewDate;

	private String outcome;

	private String lessons;

	@Column(name = "goal_id")
	private UUID goalId;

	protected Decision() {
	}

	Decision(UUID userId, DecisionRequest request, LocalDate decidedOn) {
		super(userId);
		apply(request, decidedOn);
	}

	void apply(DecisionRequest r, LocalDate decided) {
		title = r.title().trim();
		context = Texts.clean(r.context());
		problem = Texts.clean(r.problem());
		alternatives = Texts.clean(r.alternatives());
		decision = Texts.clean(r.decision());
		justification = Texts.clean(r.justification());
		status = r.status();
		decidedOn = decided;
		reviewDate = r.reviewDate();
		outcome = Texts.clean(r.outcome());
		lessons = Texts.clean(r.lessons());
		goalId = r.goalId();
	}

	DecisionResponse toResponse(LocalDate today) {
		return new DecisionResponse(getId(), title, context, problem, alternatives, decision, justification, status,
				decidedOn, reviewDate, outcome, lessons, goalId, isReviewDue(today));
	}

	/** Decidida, com data de revisão já alcançada e ainda não revisada. */
	public boolean isReviewDue(LocalDate today) {
		return status == Status.DECIDED && reviewDate != null && !reviewDate.isAfter(today);
	}

	public Status getStatus() {
		return status;
	}

	public LocalDate getDecidedOn() {
		return decidedOn;
	}

	public LocalDate getReviewDate() {
		return reviewDate;
	}

	public String getTitle() {
		return title;
	}
}
