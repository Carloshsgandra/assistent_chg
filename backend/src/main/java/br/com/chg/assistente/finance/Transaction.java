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

/**
 * Lançamento financeiro. {@code amount} é o valor previsto; {@code paidAmount}/{@code paidDate} registram o que de
 * fato foi pago ou recebido (podem diferir do previsto).
 */
@Entity
@Table(name = "fin_transactions")
public class Transaction extends OwnedEntity {

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 8)
	private FinKind kind;

	@Column(nullable = false, length = 160)
	private String description;

	@Column(nullable = false, precision = 14, scale = 2)
	private BigDecimal amount;

	@Column(name = "due_date", nullable = false)
	private LocalDate dueDate;

	@Column(name = "paid_amount", precision = 14, scale = 2)
	private BigDecimal paidAmount;

	@Column(name = "paid_date")
	private LocalDate paidDate;

	@Column(name = "category_id")
	private UUID categoryId;

	private boolean fixed;

	@Column(name = "debt_id")
	private UUID debtId;

	@Column(name = "source_id")
	private UUID sourceId;

	private String notes;

	/** Identificador enviado pelo cliente para não duplicar um lançamento reenviado. */
	@Column(name = "client_ref", length = 64)
	private String clientRef;

	@Column(name = "installment_group")
	private UUID installmentGroup;

	protected Transaction() {
	}

	Transaction(UUID userId, FinanceDtos.TransactionRequest request) {
		super(userId);
		apply(request);
	}

	/** Cópia planejada de um lançamento fixo para outra data (planejamento do mês seguinte). */
	Transaction copyTo(LocalDate date) {
		Transaction t = new Transaction(getUserId(), new FinanceDtos.TransactionRequest(kind, description, amount, date,
				categoryId, true, notes, null, null));
		t.sourceId = sourceId == null ? getId() : sourceId;
		return t;
	}

	static Transaction debtPayment(UUID userId, UUID debtId, String creditor, BigDecimal amount, LocalDate date) {
		Transaction t = new Transaction(userId, new FinanceDtos.TransactionRequest(FinKind.EXPENSE,
				"Pagamento: " + creditor, amount, date, null, false, null, amount, date));
		t.debtId = debtId;
		return t;
	}

	void setClientRef(String clientRef) {
		this.clientRef = clientRef;
	}

	void setInstallmentGroup(UUID group) {
		this.installmentGroup = group;
	}

	public UUID getInstallmentGroup() {
		return installmentGroup;
	}

	void apply(FinanceDtos.TransactionRequest r) {
		this.kind = r.kind();
		this.description = r.description().trim();
		this.amount = r.amount();
		this.dueDate = r.dueDate();
		this.categoryId = r.categoryId();
		this.fixed = r.fixed();
		this.notes = Texts.clean(r.notes());
		if (r.paidDate() != null) {
			pay(r.paidAmount() == null ? r.amount() : r.paidAmount(), r.paidDate());
		}
		else {
			unpay();
		}
	}

	void setCategoryId(UUID categoryId) {
		this.categoryId = categoryId;
	}

	void pay(BigDecimal value, LocalDate date) {
		this.paidAmount = value;
		this.paidDate = date;
	}

	void unpay() {
		this.paidAmount = null;
		this.paidDate = null;
	}

	public boolean isPaid() {
		return paidDate != null;
	}

	/** Valor que conta no realizado (pago) ou, se pendente, no previsto. */
	public BigDecimal effectiveAmount() {
		return isPaid() ? paidAmount : amount;
	}

	public FinKind getKind() {
		return kind;
	}

	public String getDescription() {
		return description;
	}

	public BigDecimal getAmount() {
		return amount;
	}

	public LocalDate getDueDate() {
		return dueDate;
	}

	public BigDecimal getPaidAmount() {
		return paidAmount;
	}

	public LocalDate getPaidDate() {
		return paidDate;
	}

	public UUID getCategoryId() {
		return categoryId;
	}

	public boolean isFixed() {
		return fixed;
	}

	public UUID getDebtId() {
		return debtId;
	}

	public UUID getSourceId() {
		return sourceId;
	}

	public String getNotes() {
		return notes;
	}
}
