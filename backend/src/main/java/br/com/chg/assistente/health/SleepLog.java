package br.com.chg.assistente.health;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

import br.com.chg.assistente.health.HealthDtos.SleepRequest;
import br.com.chg.assistente.health.HealthDtos.SleepResponse;
import br.com.chg.assistente.shared.domain.OwnedEntity;
import br.com.chg.assistente.shared.domain.Texts;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;

/** Horas dormidas na noite que terminou em {@code day}. */
@Entity
@Table(name = "health_sleep")
public class SleepLog extends OwnedEntity {

	@Column(nullable = false)
	private LocalDate day;

	@Column(nullable = false, precision = 4, scale = 2)
	private BigDecimal hours;

	private Integer quality;

	private String notes;

	protected SleepLog() {
	}

	SleepLog(UUID userId, LocalDate day) {
		super(userId);
		this.day = day;
	}

	void apply(SleepRequest r) {
		hours = r.hours();
		quality = r.quality();
		notes = Texts.clean(r.notes());
	}

	SleepResponse toResponse() {
		return new SleepResponse(getId(), day, hours, quality, notes);
	}

	public LocalDate getDay() {
		return day;
	}

	public BigDecimal getHours() {
		return hours;
	}
}
