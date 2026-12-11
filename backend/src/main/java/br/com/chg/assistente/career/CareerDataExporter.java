package br.com.chg.assistente.career;

import java.util.Map;
import java.util.UUID;

import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

import br.com.chg.assistente.shared.privacy.PersonalDataExporter;

@Component
@Order(22)
class CareerDataExporter implements PersonalDataExporter {

	private final CareerService career;

	CareerDataExporter(CareerService career) {
		this.career = career;
	}

	@Override
	public String section() {
		return "career";
	}

	@Override
	public Object export(UUID userId) {
		return Map.of("skills", career.skills(userId), "entries", career.entries(userId, null), "salaries",
				career.salaries(userId));
	}
}
