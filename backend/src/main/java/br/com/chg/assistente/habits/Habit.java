package br.com.chg.assistente.habits;

import java.time.DayOfWeek;
import java.util.Set;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;

import br.com.chg.assistente.shared.domain.OwnedEntity;
import br.com.chg.assistente.shared.domain.Weekdays;

@Entity
@Table(name = "habits")
public class Habit extends OwnedEntity {

	@Column(nullable = false, length = 120)
	private String name;

	private String description;

	@Column(name = "days_mask", nullable = false)
	private int daysMask;

	private boolean archived;

	protected Habit() {
	}

	Habit(UUID userId, HabitRequest request) {
		super(userId);
		apply(request);
	}

	void apply(HabitRequest r) {
		this.name = r.name().trim();
		this.description = r.description() == null || r.description().isBlank() ? null : r.description().trim();
		this.daysMask = Weekdays.toMask(r.days());
		this.archived = r.archived();
	}

	public boolean isScheduledOn(DayOfWeek day) {
		return Weekdays.contains(daysMask, day);
	}

	public String getName() {
		return name;
	}

	public String getDescription() {
		return description;
	}

	public int getDaysMask() {
		return daysMask;
	}

	public boolean isArchived() {
		return archived;
	}

	Set<DayOfWeek> days() {
		return Set.copyOf(Weekdays.fromMask(daysMask));
	}
}
