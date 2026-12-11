package br.com.chg.assistente.studies;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/** Revisão espaçada de uma sessão de estudo. */
@Entity
@Table(name = "study_reviews")
public class Review {

	/** Intervalos clássicos de revisão espaçada, em dias após a sessão. */
	static final int[] INTERVALS = { 1, 7, 30 };

	@Id
	private UUID id;

	@Column(name = "user_id", nullable = false, updatable = false)
	private UUID userId;

	@Column(name = "session_id", nullable = false, updatable = false)
	private UUID sessionId;

	@Column(name = "due_date", nullable = false)
	private LocalDate dueDate;

	@Column(name = "done_at")
	private Instant doneAt;

	@Column(name = "created_at", nullable = false, updatable = false)
	private Instant createdAt;

	protected Review() {
	}

	Review(UUID userId, UUID sessionId, LocalDate dueDate) {
		this.id = UUID.randomUUID();
		this.userId = userId;
		this.sessionId = sessionId;
		this.dueDate = dueDate;
		this.createdAt = Instant.now();
	}

	void complete() {
		doneAt = Instant.now();
	}

	public UUID getId() {
		return id;
	}

	public UUID getUserId() {
		return userId;
	}

	public UUID getSessionId() {
		return sessionId;
	}

	public LocalDate getDueDate() {
		return dueDate;
	}

	public Instant getDoneAt() {
		return doneAt;
	}
}
