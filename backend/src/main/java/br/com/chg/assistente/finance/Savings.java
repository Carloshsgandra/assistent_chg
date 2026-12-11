package br.com.chg.assistente.finance;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

import br.com.chg.assistente.shared.domain.OwnedEntity;
import br.com.chg.assistente.shared.domain.Texts;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;

/** "Caixinha": reserva de emergência, meta de economia ou compra planejada. O saldo é a soma das movimentações. */
@Entity
@Table(name = "fin_savings")
public class Savings extends OwnedEntity {

	public enum Kind {
		EMERGENCY, GOAL, PURCHASE
	}

	@Column(nullable = false, length = 80)
	private String name;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 12)
	private Kind kind;

	@Column(name = "target_amount", precision = 14, scale = 2)
	private BigDecimal targetAmount;

	@Column(name = "target_date")
	private LocalDate targetDate;

	@Column(name = "goal_id")
	private UUID goalId;

	private boolean archived;

	private String notes;

	protected Savings() {
	}

	Savings(UUID userId, FinanceDtos.SavingsRequest request) {
		super(userId);
		apply(request);
	}

	void apply(FinanceDtos.SavingsRequest r) {
		this.name = r.name().trim();
		this.kind = r.kind();
		this.targetAmount = r.targetAmount();
		this.targetDate = r.targetDate();
		this.goalId = r.goalId();
		this.archived = r.archived();
		this.notes = Texts.clean(r.notes());
	}

	public String getName() {
		return name;
	}

	public Kind getKind() {
		return kind;
	}

	public BigDecimal getTargetAmount() {
		return targetAmount;
	}

	public LocalDate getTargetDate() {
		return targetDate;
	}

	public UUID getGoalId() {
		return goalId;
	}

	public boolean isArchived() {
		return archived;
	}

	public String getNotes() {
		return notes;
	}
}
