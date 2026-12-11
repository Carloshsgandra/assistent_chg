package br.com.chg.assistente.career;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

import br.com.chg.assistente.career.CareerDtos.SalaryKind;
import br.com.chg.assistente.career.CareerDtos.SalaryRequest;
import br.com.chg.assistente.career.CareerDtos.SalaryResponse;
import br.com.chg.assistente.shared.domain.OwnedEntity;
import br.com.chg.assistente.shared.domain.Texts;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;

/** Salário recebido (ACTUAL) ou pretendido (TARGET) a partir de uma data. */
@Entity
@Table(name = "career_salary")
public class SalaryRecord extends OwnedEntity {

	@Column(nullable = false)
	private LocalDate day;

	@Column(nullable = false, precision = 14, scale = 2)
	private BigDecimal amount;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 8)
	private SalaryKind kind;

	private String note;

	protected SalaryRecord() {
	}

	SalaryRecord(UUID userId, SalaryRequest request) {
		super(userId);
		apply(request);
	}

	void apply(SalaryRequest r) {
		day = r.date();
		amount = r.amount();
		kind = r.kind();
		note = Texts.clean(r.note());
	}

	SalaryResponse toResponse() {
		return new SalaryResponse(getId(), day, amount, kind, note);
	}

	public LocalDate getDay() {
		return day;
	}

	public SalaryKind getKind() {
		return kind;
	}

	public BigDecimal getAmount() {
		return amount;
	}
}
