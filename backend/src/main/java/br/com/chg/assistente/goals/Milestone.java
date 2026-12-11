package br.com.chg.assistente.goals;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

/** Etapa intermediária de um objetivo. */
@Entity
@Table(name = "goal_milestones")
public class Milestone {

	@Id
	private UUID id;

	@ManyToOne(fetch = FetchType.LAZY, optional = false)
	@JoinColumn(name = "goal_id", nullable = false, updatable = false)
	private Goal goal;

	@Column(nullable = false, length = 200)
	private String title;

	@Column(name = "due_date")
	private LocalDate dueDate;

	@Column(name = "done_at")
	private Instant doneAt;

	@Column(nullable = false)
	private int position;

	@Column(name = "created_at", nullable = false, updatable = false)
	private Instant createdAt;

	protected Milestone() {
	}

	Milestone(Goal goal, String title, LocalDate dueDate, int position, Instant now) {
		this.id = UUID.randomUUID();
		this.goal = goal;
		this.title = title;
		this.dueDate = dueDate;
		this.position = position;
		this.createdAt = now;
	}

	void update(String title, LocalDate dueDate, boolean done, Instant now) {
		this.title = title;
		this.dueDate = dueDate;
		if (done && doneAt == null) {
			doneAt = now;
		}
		else if (!done) {
			doneAt = null;
		}
	}

	public UUID getId() {
		return id;
	}

	public String getTitle() {
		return title;
	}

	public LocalDate getDueDate() {
		return dueDate;
	}

	public Instant getDoneAt() {
		return doneAt;
	}

	public boolean isDone() {
		return doneAt != null;
	}

	public int getPosition() {
		return position;
	}
}
