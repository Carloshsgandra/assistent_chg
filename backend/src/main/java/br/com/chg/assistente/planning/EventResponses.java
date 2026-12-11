package br.com.chg.assistente.planning;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.UUID;

import br.com.chg.assistente.shared.domain.LifeArea;
import br.com.chg.assistente.shared.domain.Weekdays;

public final class EventResponses {

	private EventResponses() {
	}

	/** O evento cadastrado (a série, no caso de recorrentes). */
	public record EventResponse(UUID id, String title, String notes, String location, LifeArea category,
			EventKind kind, LocalDate date, LocalTime startTime, LocalTime endTime, List<DayOfWeek> repeatDays,
			LocalDate repeatUntil, UUID taskId, List<LocalDate> skippedDates) {

		static EventResponse of(Event e) {
			return new EventResponse(e.getId(), e.getTitle(), e.getNotes(), e.getLocation(), e.getCategory(),
					e.getKind(), e.getStartDate(), e.getStartTime(), e.getEndTime(), Weekdays.fromMask(e.getRepeatDays()),
					e.getRepeatUntil(), e.getTaskId(), e.getExceptions().stream().sorted().toList());
		}
	}

	/** Uma ocorrência concreta num dia (o que a agenda desenha). */
	public record Occurrence(UUID eventId, LocalDate date, String title, String location, LifeArea category,
			EventKind kind, LocalTime startTime, LocalTime endTime, boolean allDay, boolean recurring, UUID taskId) {

		static Occurrence of(Event e, LocalDate day) {
			return new Occurrence(e.getId(), day, e.getTitle(), e.getLocation(), e.getCategory(), e.getKind(),
					e.getStartTime(), e.getEndTime(), e.isAllDay(), e.isRecurring(), e.getTaskId());
		}

		public int durationMinutes() {
			return allDay ? 0 : (int) java.time.Duration.between(startTime, endTime).toMinutes();
		}
	}
}
