package br.com.chg.assistente.health;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "health_settings")
public class HealthSettings {

	@Id
	@Column(name = "user_id")
	private UUID userId;

	@Column(name = "weekly_workout_target")
	private Integer weeklyWorkoutTarget;

	@Column(name = "sleep_target_hours", precision = 4, scale = 2)
	private BigDecimal sleepTargetHours;

	@Column(name = "updated_at", nullable = false)
	private Instant updatedAt;

	protected HealthSettings() {
	}

	HealthSettings(UUID userId) {
		this.userId = userId;
		this.updatedAt = Instant.now();
	}

	void apply(Integer workouts, BigDecimal sleep) {
		weeklyWorkoutTarget = workouts;
		sleepTargetHours = sleep;
		updatedAt = Instant.now();
	}

	public Integer getWeeklyWorkoutTarget() {
		return weeklyWorkoutTarget;
	}

	public BigDecimal getSleepTargetHours() {
		return sleepTargetHours;
	}
}
