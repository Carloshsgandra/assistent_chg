package br.com.chg.assistente.studies;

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

/** Contratos HTTP de faculdade e estudos. */
public final class StudyDtos {

	private StudyDtos() {
	}

	public enum SubjectKind {
		COLLEGE, PROGRAMMING, LANGUAGE, OTHER
	}

	public enum AssessmentKind {
		EXAM, ASSIGNMENT, PRESENTATION, PROJECT, OTHER
	}

	public enum SessionKind {
		STUDY, PRACTICE, PROJECT, REVIEW
	}

	public record SubjectRequest(
			@NotBlank(message = "Informe o nome.") @Size(max = 120, message = "Máximo de 120 caracteres.") String name,
			@NotNull(message = "Escolha o tipo.") SubjectKind kind,
			@Size(max = 40, message = "Máximo de 40 caracteres.") String term,
			@Size(max = 120, message = "Máximo de 120 caracteres.") String teacher,
			@Min(value = 1, message = "Meta semanal inválida.") @Max(value = 10080, message = "Meta semanal inválida.") Integer weeklyGoalMinutes,
			@Min(value = 0, message = "Nível de 0 a 5.") @Max(value = 5, message = "Nível de 0 a 5.") Integer level,
			@Min(value = 0, message = "Nível de 0 a 5.") @Max(value = 5, message = "Nível de 0 a 5.") Integer targetLevel,
			boolean archived,
			@Size(max = 5000, message = "Máximo de 5000 caracteres.") String notes) {
	}

	public record SubjectResponse(UUID id, String name, SubjectKind kind, String term, String teacher,
			Integer weeklyGoalMinutes, Integer level, Integer targetLevel, boolean archived, String notes) {
	}

	public record AssessmentRequest(
			@NotNull(message = "Informe a disciplina.") UUID subjectId,
			@NotNull(message = "Escolha o tipo.") AssessmentKind kind,
			@NotBlank(message = "Informe o título.") @Size(max = 160, message = "Máximo de 160 caracteres.") String title,
			@NotNull(message = "Informe a data.") LocalDate dueDate,
			@DecimalMin(value = "0.01", message = "Peso inválido.") @Digits(integer = 3, fraction = 2, message = "Peso inválido.") BigDecimal weight,
			@DecimalMin(value = "0", message = "Nota inválida.") @Digits(integer = 4, fraction = 2, message = "Nota inválida.") BigDecimal grade,
			@DecimalMin(value = "0.01", message = "Nota máxima inválida.") @Digits(integer = 4, fraction = 2, message = "Nota máxima inválida.") BigDecimal maxGrade,
			boolean done,
			@Size(max = 5000, message = "Máximo de 5000 caracteres.") String notes) {
	}

	public record AssessmentResponse(UUID id, UUID subjectId, String subjectName, AssessmentKind kind, String title,
			LocalDate dueDate, BigDecimal weight, BigDecimal grade, BigDecimal maxGrade, boolean done, String notes,
			boolean overdue) {
	}

	public record SessionRequest(
			@NotNull(message = "Informe a disciplina.") UUID subjectId,
			LocalDate date,
			@NotNull(message = "Informe os minutos.") @Min(value = 1, message = "De 1 a 1440 minutos.") @Max(value = 1440, message = "De 1 a 1440 minutos.") Integer minutes,
			@NotNull(message = "Escolha o tipo.") SessionKind kind,
			@NotBlank(message = "O que foi estudado?") @Size(max = 300, message = "Máximo de 300 caracteres.") String content,
			@Size(max = 5000, message = "Máximo de 5000 caracteres.") String notes,
			boolean scheduleReviews) {
	}

	public record SessionResponse(UUID id, UUID subjectId, String subjectName, LocalDate date, int minutes,
			SessionKind kind, String content, String notes, int pendingReviews) {
	}

	public record ReviewResponse(UUID id, UUID sessionId, UUID subjectId, String subjectName, String content,
			LocalDate dueDate, boolean overdue) {
	}

	public record MaterialRequest(
			@NotNull(message = "Informe a disciplina.") UUID subjectId,
			@NotBlank(message = "Informe o título.") @Size(max = 160, message = "Máximo de 160 caracteres.") String title,
			@Size(max = 500, message = "Máximo de 500 caracteres.") @Pattern(regexp = "^(https?://\\S+)?$", message = "Use um link http(s).") String url,
			@Size(max = 5000, message = "Máximo de 5000 caracteres.") String notes) {
	}

	public record MaterialResponse(UUID id, UUID subjectId, String title, String url, String notes) {
	}

	/** average: média ponderada das notas lançadas, normalizada para 0–10 (null sem notas). */
	public record SubjectStats(SubjectResponse subject, int minutesThisWeek, Integer weeklyGoalMinutes,
			int minutesLast28Days, BigDecimal average, AssessmentResponse nextAssessment, int materials) {
	}

	public record WeekPoint(LocalDate weekStart, int minutes) {
	}

	public record Overview(LocalDate weekStart, int minutesThisWeek, int goalThisWeek, List<SubjectStats> subjects,
			List<AssessmentResponse> upcoming, List<ReviewResponse> reviewsDue, List<WeekPoint> weeks,
			List<SubjectResponse> gaps) {
	}
}
