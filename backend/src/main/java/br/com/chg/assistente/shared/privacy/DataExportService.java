package br.com.chg.assistente.shared.privacy;

import java.time.Clock;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class DataExportService {

	public static final int FORMAT_VERSION = 1;

	private final List<PersonalDataExporter> exporters;
	private final Clock clock;

	public DataExportService(List<PersonalDataExporter> exporters, Clock clock) {
		this.exporters = exporters;
		this.clock = clock;
	}

	@Transactional(readOnly = true)
	public Map<String, Object> exportAll(UUID userId) {
		Map<String, Object> result = new LinkedHashMap<>();
		result.put("formatVersion", FORMAT_VERSION);
		result.put("exportedAt", Instant.now(clock));
		for (PersonalDataExporter exporter : exporters) {
			result.put(exporter.section(), exporter.export(userId));
		}
		return result;
	}
}
