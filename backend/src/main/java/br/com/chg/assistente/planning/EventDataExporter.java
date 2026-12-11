package br.com.chg.assistente.planning;

import java.util.UUID;

import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

import br.com.chg.assistente.shared.privacy.PersonalDataExporter;

@Component
@Order(12)
class EventDataExporter implements PersonalDataExporter {

	private final EventService service;

	EventDataExporter(EventService service) {
		this.service = service;
	}

	@Override
	public String section() {
		return "events";
	}

	@Override
	public Object export(UUID userId) {
		return service.all(userId);
	}
}
