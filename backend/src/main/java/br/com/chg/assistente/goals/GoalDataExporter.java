package br.com.chg.assistente.goals;

import java.util.UUID;

import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

import br.com.chg.assistente.shared.privacy.PersonalDataExporter;

@Component
@Order(10)
class GoalDataExporter implements PersonalDataExporter {

	private final GoalService service;

	GoalDataExporter(GoalService service) {
		this.service = service;
	}

	@Override
	public String section() {
		return "goals";
	}

	@Override
	public Object export(UUID userId) {
		return service.list(userId, null, null);
	}
}
