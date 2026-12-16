package br.com.chg.assistente.finance;

import java.util.UUID;

import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

import br.com.chg.assistente.shared.privacy.PersonalDataExporter;

/** Exporta só os metadados das chaves; a chave em si não existe no servidor. */
@Component
@Order(21)
class ShortcutKeyDataExporter implements PersonalDataExporter {

	private final ShortcutKeyService keys;

	ShortcutKeyDataExporter(ShortcutKeyService keys) {
		this.keys = keys;
	}

	@Override
	public String section() {
		return "shortcutKeys";
	}

	@Override
	public Object export(UUID userId) {
		return keys.list(userId);
	}
}
