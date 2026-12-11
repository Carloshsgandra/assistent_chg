package br.com.chg.assistente.tasks;

import java.io.Serializable;
import java.time.LocalDate;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;

/** Uma das (no máximo) três prioridades de um dia. */
@Entity
@Table(name = "daily_priorities")
public class DailyPriority {

	@Embeddable
	public record Key(@Column(name = "user_id") UUID userId, @Column(name = "day") LocalDate day,
			@Column(name = "rank") short rank) implements Serializable {
	}

	@EmbeddedId
	private Key key;

	@Column(name = "task_id", nullable = false)
	private UUID taskId;

	protected DailyPriority() {
	}

	DailyPriority(UUID userId, LocalDate day, int rank, UUID taskId) {
		this.key = new Key(userId, day, (short) rank);
		this.taskId = taskId;
	}

	public int rank() {
		return key.rank();
	}

	public UUID taskId() {
		return taskId;
	}
}
