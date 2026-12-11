package br.com.chg.assistente.habits;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public record HabitResponse(UUID id, String name, String description, List<DayOfWeek> days, boolean archived,
		List<LocalDate> checks, boolean scheduledToday, boolean doneToday, HabitStats stats) {
}
