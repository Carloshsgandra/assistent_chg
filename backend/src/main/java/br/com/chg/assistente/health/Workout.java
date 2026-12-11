package br.com.chg.assistente.health;

import java.time.LocalDate;
import java.util.UUID;

import br.com.chg.assistente.health.HealthDtos.WorkoutKind;
import br.com.chg.assistente.health.HealthDtos.WorkoutRequest;
import br.com.chg.assistente.health.HealthDtos.WorkoutResponse;
import br.com.chg.assistente.shared.domain.OwnedEntity;
import br.com.chg.assistente.shared.domain.Texts;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;

@Entity
@Table(name = "health_workouts")
public class Workout extends OwnedEntity {

	@Column(nullable = false)
	private LocalDate day;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 10)
	private WorkoutKind kind;

	@Column(nullable = false)
	private int minutes;

	private Integer intensity;

	private String notes;

	protected Workout() {
	}

	Workout(UUID userId, WorkoutRequest request, LocalDate date) {
		super(userId);
		apply(request, date);
	}

	void apply(WorkoutRequest r, LocalDate date) {
		day = date;
		kind = r.kind();
		minutes = r.minutes();
		intensity = r.intensity();
		notes = Texts.clean(r.notes());
	}

	WorkoutResponse toResponse() {
		return new WorkoutResponse(getId(), day, kind, minutes, intensity, notes);
	}

	public LocalDate getDay() {
		return day;
	}

	public int getMinutes() {
		return minutes;
	}
}
