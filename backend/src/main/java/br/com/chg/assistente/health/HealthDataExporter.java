package br.com.chg.assistente.health;

import java.util.Map;
import java.util.UUID;

import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

import br.com.chg.assistente.shared.privacy.PersonalDataExporter;

@Component
@Order(23)
class HealthDataExporter implements PersonalDataExporter {

	private final HealthService health;

	HealthDataExporter(HealthService health) {
		this.health = health;
	}

	@Override
	public String section() {
		return "health";
	}

	@Override
	public Object export(UUID userId) {
		return Map.of("settings", health.settings(userId), "workouts",
				health.allWorkouts(userId).stream().map(Workout::toResponse).toList(), "sleep",
				health.allSleep(userId).stream().map(SleepLog::toResponse).toList());
	}
}
