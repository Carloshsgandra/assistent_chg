package br.com.chg.assistente.tasks;

import java.util.UUID;

import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

import br.com.chg.assistente.shared.privacy.PersonalDataExporter;

@Component
@Order(11)
class TaskDataExporter implements PersonalDataExporter {

	private final TaskService service;

	TaskDataExporter(TaskService service) {
		this.service = service;
	}

	@Override
	public String section() {
		return "tasks";
	}

	@Override
	public Object export(UUID userId) {
		return service.all(userId);
	}
}
