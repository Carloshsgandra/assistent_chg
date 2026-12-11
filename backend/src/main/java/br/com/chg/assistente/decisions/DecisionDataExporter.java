package br.com.chg.assistente.decisions;

import java.util.Map;
import java.util.UUID;

import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

import br.com.chg.assistente.shared.privacy.PersonalDataExporter;

@Component
@Order(25)
class DecisionDataExporter implements PersonalDataExporter {

	private final DecisionService decisions;

	DecisionDataExporter(DecisionService decisions) {
		this.decisions = decisions;
	}

	@Override
	public String section() {
		return "decisions";
	}

	@Override
	public Object export(UUID userId) {
		return Map.of("decisions", decisions.list(userId, null));
	}
}
