package br.com.chg.assistente.shared.privacy;

import java.util.UUID;

/**
 * Cada módulo que guarda dados pessoais implementa esta interface para participar da exportação (LGPD).
 */
public interface PersonalDataExporter {

	/** Nome da seção no arquivo exportado (ex.: "profile", "sessions"). */
	String section();

	Object export(UUID userId);
}
