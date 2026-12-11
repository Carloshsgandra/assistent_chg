package br.com.chg.assistente.habits;

import java.io.Serializable;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;

@Entity
@Table(name = "habit_checks")
public class HabitCheck {

	@Embeddable
	public record Key(@Column(name = "habit_id") UUID habitId, @Column(name = "day") LocalDate day)
			implements Serializable {
	}

	@EmbeddedId
	private Key key;

	@Column(name = "created_at", nullable = false)
	private Instant createdAt;

	protected HabitCheck() {
	}

	HabitCheck(UUID habitId, LocalDate day, Instant now) {
		this.key = new Key(habitId, day);
		this.createdAt = now;
	}

	public UUID habitId() {
		return key.habitId();
	}

	public LocalDate day() {
		return key.day();
	}
}
