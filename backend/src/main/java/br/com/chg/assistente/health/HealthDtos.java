package br.com.chg.assistente.health;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Contratos HTTP de saúde e treino. */
public final class HealthDtos {

	private HealthDtos() {
	}

	public enum WorkoutKind {
		STRENGTH, CARDIO, MOBILITY, SPORT, WALK, OTHER
	}

	public record SettingsRequest(
			@Min(value = 1, message = "De 1 a 14 treinos por semana.") @Max(value = 14, message = "De 1 a 14 treinos por semana.") Integer weeklyWorkoutTarget,
			@DecimalMin(value = "3", message = "Entre 3 e 14 horas.") @DecimalMax(value = "14", message = "Entre 3 e 14 horas.") @Digits(integer = 2, fraction = 2, message = "Valor inválido.") BigDecimal sleepTargetHours) {
	}

	public record Settings(Integer weeklyWorkoutTarget, BigDecimal sleepTargetHours) {
	}

	public record WorkoutRequest(
			LocalDate date,
			@NotNull(message = "Escolha o tipo.") WorkoutKind kind,
			@NotNull(message = "Informe os minutos.") @Min(value = 1, message = "De 1 a 600 minutos.") @Max(value = 600, message = "De 1 a 600 minutos.") Integer minutes,
			@Min(value = 1, message = "Intensidade de 1 a 3.") @Max(value = 3, message = "Intensidade de 1 a 3.") Integer intensity,
			@Size(max = 1000, message = "Máximo de 1000 caracteres.") String notes) {
	}

	public record WorkoutResponse(UUID id, LocalDate date, WorkoutKind kind, int minutes, Integer intensity,
			String notes) {
	}

	public record SleepRequest(
			@NotNull(message = "Informe a data.") LocalDate date,
			@NotNull(message = "Informe as horas.") @DecimalMin(value = "0.25", message = "Entre 0,25 e 24 horas.") @DecimalMax(value = "24", message = "Entre 0,25 e 24 horas.") @Digits(integer = 2, fraction = 2, message = "Valor inválido.") BigDecimal hours,
			@Min(value = 1, message = "Qualidade de 1 a 5.") @Max(value = 5, message = "Qualidade de 1 a 5.") Integer quality,
			@Size(max = 1000, message = "Máximo de 1000 caracteres.") String notes) {
	}

	public record SleepResponse(UUID id, LocalDate date, BigDecimal hours, Integer quality, String notes) {
	}

	public record WeekPoint(LocalDate weekStart, int workouts, int minutes, BigDecimal avgSleep) {
	}

	/** avgSleep7: média das noites registradas nos últimos 7 dias (null sem registros). */
	public record Overview(Settings settings, LocalDate weekStart, int workoutsThisWeek, int minutesThisWeek,
			BigDecimal avgSleep7, int nightsLogged7, List<WeekPoint> weeks, List<WorkoutResponse> recentWorkouts,
			List<SleepResponse> recentSleep) {
	}
}
