package br.com.chg.assistente.tasks;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

import br.com.chg.assistente.shared.domain.LifeArea;

public record TaskResponse(
		UUID id,
		String title,
		String notes,
		TaskStatus status,
		boolean important,
		boolean urgent,
		String quadrant,
		LifeArea area,
		LocalDate dueDate,
		LocalDate plannedDate,
		Integer estimateMinutes,
		Recurrence recurrence,
		UUID goalId,
		boolean overdue,
		Instant completedAt,
		Instant createdAt) {

	public static TaskResponse of(Task t, LocalDate today) {
		boolean overdue = t.isOpen() && t.getDueDate() != null && t.getDueDate().isBefore(today);
		return new TaskResponse(t.getId(), t.getTitle(), t.getNotes(), t.getStatus(), t.isImportant(), t.isUrgent(),
				quadrant(t), t.getArea(), t.getDueDate(), t.getPlannedDate(), t.getEstimateMinutes(), t.getRecurrence(),
				t.getGoalId(), overdue, t.getCompletedAt(), t.getCreatedAt());
	}

	/** Matriz de Eisenhower: DO (importante+urgente), PLAN, DELEGATE (urgente, não importante), DROP. */
	static String quadrant(Task t) {
		if (t.isImportant()) {
			return t.isUrgent() ? "DO" : "PLAN";
		}
		return t.isUrgent() ? "DELEGATE" : "DROP";
	}
}
