package br.com.chg.assistente.finance;

import java.math.BigDecimal;
import java.util.UUID;

import br.com.chg.assistente.shared.domain.OwnedEntity;
import br.com.chg.assistente.shared.domain.Texts;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;

@Entity
@Table(name = "fin_debts")
public class Debt extends OwnedEntity {

	@Column(nullable = false, length = 120)
	private String creditor;

	private String description;

	@Column(name = "original_amount", nullable = false, precision = 14, scale = 2)
	private BigDecimal originalAmount;

	@Column(nullable = false, precision = 14, scale = 2)
	private BigDecimal balance;

	@Column(name = "monthly_interest_rate", precision = 6, scale = 3)
	private BigDecimal monthlyInterestRate;

	@Column(name = "minimum_payment", precision = 14, scale = 2)
	private BigDecimal minimumPayment;

	@Column(name = "due_day")
	private Integer dueDay;

	protected Debt() {
	}

	Debt(UUID userId, FinanceDtos.DebtRequest request) {
		super(userId);
		apply(request);
	}

	void apply(FinanceDtos.DebtRequest r) {
		this.creditor = r.creditor().trim();
		this.description = Texts.clean(r.description());
		this.originalAmount = r.originalAmount();
		this.balance = r.balance() == null ? r.originalAmount() : r.balance();
		this.monthlyInterestRate = r.monthlyInterestRate();
		this.minimumPayment = r.minimumPayment();
		this.dueDay = r.dueDay();
	}

	/** Abate um pagamento do saldo (sem ficar negativo). Juros não são lançados automaticamente. */
	void registerPayment(BigDecimal amount) {
		this.balance = balance.subtract(amount).max(BigDecimal.ZERO);
	}

	public String getCreditor() {
		return creditor;
	}

	public String getDescription() {
		return description;
	}

	public BigDecimal getOriginalAmount() {
		return originalAmount;
	}

	public BigDecimal getBalance() {
		return balance;
	}

	public BigDecimal getMonthlyInterestRate() {
		return monthlyInterestRate;
	}

	public BigDecimal getMinimumPayment() {
		return minimumPayment;
	}

	public Integer getDueDay() {
		return dueDay;
	}
}
