package br.com.chg.assistente.finance;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/** Depósito (valor positivo) ou retirada (negativo) de uma caixinha. */
@Entity
@Table(name = "fin_savings_moves")
public class SavingsMove {

	@Id
	private UUID id;

	@Column(name = "savings_id", nullable = false, updatable = false)
	private UUID savingsId;

	@Column(nullable = false)
	private LocalDate day;

	@Column(nullable = false, precision = 14, scale = 2)
	private BigDecimal amount;

	@Column(length = 200)
	private String note;

	@Column(name = "created_at", nullable = false, updatable = false)
	private Instant createdAt;

	protected SavingsMove() {
	}

	SavingsMove(UUID savingsId, LocalDate day, BigDecimal amount, String note) {
		this.id = UUID.randomUUID();
		this.savingsId = savingsId;
		this.day = day;
		this.amount = amount;
		this.note = note;
		this.createdAt = Instant.now();
	}

	public UUID getId() {
		return id;
	}

	public UUID getSavingsId() {
		return savingsId;
	}

	public LocalDate getDay() {
		return day;
	}

	public BigDecimal getAmount() {
		return amount;
	}

	public String getNote() {
		return note;
	}
}
