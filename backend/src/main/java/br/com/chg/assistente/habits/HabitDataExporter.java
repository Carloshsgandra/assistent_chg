package br.com.chg.assistente.habits;

import java.util.UUID;

import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

import br.com.chg.assistente.shared.privacy.PersonalDataExporter;

@Component
@Order(13)
class HabitDataExporter implements PersonalDataExporter {

	private final HabitService service;
	private final HabitCheckRepository checks;
	private final HabitRepository habits;

	HabitDataExporter(HabitService service, HabitCheckRepository checks, HabitRepository habits) {
		this.service = service;
		this.checks = checks;
		this.habits = habits;
	}

	@Override
	public String section() {
		return "habits";
	}

	@Override
	public Object export(UUID userId) {
		var ids = habits.findByUserIdOrderByCreatedAtAsc(userId).stream().map(Habit::getId).toList();
		var allChecks = ids.isEmpty() ? java.util.List.<HabitCheck>of()
				: checks.findInRange(ids, java.time.LocalDate.of(1970, 1, 1), java.time.LocalDate.of(9999, 12, 31));
		return java.util.Map.of("habits", service.list(userId, null, null, true), "checks",
				allChecks.stream().map(c -> java.util.Map.of("habitId", c.habitId(), "date", c.day())).toList());
	}
}
