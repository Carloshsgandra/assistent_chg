package br.com.chg.assistente.finance;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;

/** Limite de gasto de uma categoria num mês. */
@Entity
@Table(name = "fin_budgets")
public class Budget {

	@Embeddable
	public record Key(@Column(name = "category_id") UUID categoryId, @Column(name = "month") LocalDate month) {
	}

	@EmbeddedId
	private Key key;

	@Column(name = "user_id", nullable = false, updatable = false)
	private UUID userId;

	@Column(name = "limit_amount", nullable = false, precision = 14, scale = 2)
	private BigDecimal limitAmount;

	protected Budget() {
	}

	Budget(UUID userId, UUID categoryId, LocalDate month, BigDecimal limitAmount) {
		this.key = new Key(categoryId, month);
		this.userId = userId;
		this.limitAmount = limitAmount;
	}

	public UUID categoryId() {
		return key.categoryId();
	}

	public LocalDate month() {
		return key.month();
	}

	public UUID getUserId() {
		return userId;
	}

	public BigDecimal getLimitAmount() {
		return limitAmount;
	}
}
