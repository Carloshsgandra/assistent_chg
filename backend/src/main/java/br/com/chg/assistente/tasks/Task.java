package br.com.chg.assistente.tasks;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;

import br.com.chg.assistente.shared.domain.LifeArea;
import br.com.chg.assistente.shared.domain.OwnedEntity;

@Entity
@Table(name = "tasks")
public class Task extends OwnedEntity {

	@Column(nullable = false, length = 200)
	private String title;

	private String notes;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 16)
	private TaskStatus status = TaskStatus.OPEN;

	private boolean important;

	private boolean urgent;

	@Enumerated(EnumType.STRING)
	@Column(length = 24)
	private LifeArea area;

	@Column(name = "due_date")
	private LocalDate dueDate;

	@Column(name = "planned_date")
	private LocalDate plannedDate;

	@Column(name = "estimate_minutes")
	private Integer estimateMinutes;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 16)
	private Recurrence recurrence = Recurrence.NONE;

	@Column(name = "recurrence_spawned")
	private boolean recurrenceSpawned;

	@Column(name = "goal_id")
	private UUID goalId;

	@Column(name = "completed_at")
	private Instant completedAt;

	protected Task() {
	}

	Task(UUID userId, TaskRequest request) {
		super(userId);
		apply(request);
	}

	void apply(TaskRequest r) {
		this.title = r.title().trim();
		this.notes = r.notes() == null || r.notes().isBlank() ? null : r.notes().trim();
		this.important = r.important();
		this.urgent = r.urgent();
		this.area = r.area();
		this.dueDate = r.dueDate();
		this.plannedDate = r.plannedDate();
		this.estimateMinutes = r.estimateMinutes();
		this.recurrence = r.recurrence() == null ? Recurrence.NONE : r.recurrence();
		this.goalId = r.goalId();
	}

	/** Conclui a tarefa. Retorna a próxima ocorrência quando for recorrente e ainda não tiver sido gerada. */
	Task complete(Instant now) {
		this.status = TaskStatus.DONE;
		this.completedAt = now;
		if (recurrence == Recurrence.NONE || recurrenceSpawned) {
			return null;
		}
		recurrenceSpawned = true;
		Task next = new Task(getUserId(), new TaskRequest(title, notes, important, urgent, area,
				dueDate == null ? null : recurrence.next(dueDate),
				plannedDate == null ? null : recurrence.next(plannedDate), estimateMinutes, recurrence, goalId));
		return next;
	}

	void reopen() {
		this.status = TaskStatus.OPEN;
		this.completedAt = null;
	}

	public boolean isOpen() {
		return status == TaskStatus.OPEN;
	}

	/** Data que manda na agenda da tarefa: o planejado ("quando vou fazer") prevalece sobre o prazo. */
	public LocalDate referenceDate() {
		return plannedDate != null ? plannedDate : dueDate;
	}

	public String getTitle() {
		return title;
	}

	public String getNotes() {
		return notes;
	}

	public TaskStatus getStatus() {
		return status;
	}

	public boolean isImportant() {
		return important;
	}

	public boolean isUrgent() {
		return urgent;
	}

	public LifeArea getArea() {
		return area;
	}

	public LocalDate getDueDate() {
		return dueDate;
	}

	public LocalDate getPlannedDate() {
		return plannedDate;
	}

	public Integer getEstimateMinutes() {
		return estimateMinutes;
	}

	public Recurrence getRecurrence() {
		return recurrence;
	}

	public UUID getGoalId() {
		return goalId;
	}

	public Instant getCompletedAt() {
		return completedAt;
	}
}
