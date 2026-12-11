package br.com.chg.assistente.career;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** Contratos HTTP de carreira. */
public final class CareerDtos {

	private CareerDtos() {
	}

	public enum SkillKind {
		TECHNICAL, BEHAVIORAL
	}

	public enum EntryKind {
		PROJECT, CERTIFICATION, COURSE, EXPERIENCE, ACHIEVEMENT, INTERVIEW
	}

	public enum EntryStatus {
		PLANNED, IN_PROGRESS, DONE
	}

	public enum SalaryKind {
		ACTUAL, TARGET
	}

	public record SkillRequest(
			@NotBlank(message = "Informe a competência.") @Size(max = 80, message = "Máximo de 80 caracteres.") String name,
			@NotNull(message = "Escolha o tipo.") SkillKind kind,
			@NotNull(message = "Informe o nível atual.") @Min(value = 1, message = "Nível de 1 a 5.") @Max(value = 5, message = "Nível de 1 a 5.") Integer level,
			@NotNull(message = "Informe o nível desejado.") @Min(value = 1, message = "Nível de 1 a 5.") @Max(value = 5, message = "Nível de 1 a 5.") Integer targetLevel,
			@Size(max = 5000, message = "Máximo de 5000 caracteres.") String notes) {
	}

	public record LevelPoint(LocalDate date, int level) {
	}

	public record SkillResponse(UUID id, String name, SkillKind kind, int level, int targetLevel, LocalDate assessedOn,
			String notes, List<LevelPoint> history) {
	}

	public record EntryRequest(
			@NotNull(message = "Escolha o tipo.") EntryKind kind,
			@NotBlank(message = "Informe o título.") @Size(max = 160, message = "Máximo de 160 caracteres.") String title,
			@Size(max = 120, message = "Máximo de 120 caracteres.") String organization,
			@NotNull(message = "Escolha a situação.") EntryStatus status,
			LocalDate startDate,
			LocalDate endDate,
			@Size(max = 500, message = "Máximo de 500 caracteres.") @Pattern(regexp = "^(https?://\\S+)?$", message = "Use um link http(s).") String url,
			@Size(max = 10000, message = "Máximo de 10000 caracteres.") String description,
			boolean portfolio) {
	}

	public record EntryResponse(UUID id, EntryKind kind, String title, String organization, EntryStatus status,
			LocalDate startDate, LocalDate endDate, String url, String description, boolean portfolio) {
	}

	public record SalaryRequest(
			@NotNull(message = "Informe a data.") LocalDate date,
			@NotNull(message = "Informe o valor.") @DecimalMin(value = "0.01", message = "O valor deve ser positivo.") @Digits(integer = 12, fraction = 2, message = "Valor inválido.") BigDecimal amount,
			@NotNull(message = "Escolha o tipo.") SalaryKind kind,
			@Size(max = 200, message = "Máximo de 200 caracteres.") String note) {
	}

	public record SalaryResponse(UUID id, LocalDate date, BigDecimal amount, SalaryKind kind, String note) {
	}

	/** gapToTarget: quanto falta do salário atual para o desejado (null sem os dois registros). */
	public record Overview(int skills, int skillsAtTarget, List<SkillResponse> biggestGaps, int projectsDone,
			int certifications, int portfolioItems, List<EntryResponse> inProgress, SalaryResponse currentSalary,
			SalaryResponse targetSalary, BigDecimal gapToTarget) {
	}
}
