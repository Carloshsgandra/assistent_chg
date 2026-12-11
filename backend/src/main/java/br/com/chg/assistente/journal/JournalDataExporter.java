package br.com.chg.assistente.journal;

import java.util.Map;
import java.util.UUID;

import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

import br.com.chg.assistente.shared.privacy.PersonalDataExporter;

@Component
@Order(24)
class JournalDataExporter implements PersonalDataExporter {

	private final JournalService journal;

	JournalDataExporter(JournalService journal) {
		this.journal = journal;
	}

	@Override
	public String section() {
		return "journal";
	}

	@Override
	public Object export(UUID userId) {
		return Map.of("entries", journal.all(userId));
	}
}
