package br.com.chg.assistente.users;

import java.time.DateTimeException;
import java.time.ZoneId;

import br.com.chg.assistente.shared.web.ApiException;

public final class Timezones {

	public static final String DEFAULT = "America/Sao_Paulo";

	private Timezones() {
	}

	/** Valida um identificador IANA (ex.: America/Sao_Paulo) e devolve a forma canônica. */
	public static String requireValid(String timezone) {
		try {
			return ZoneId.of(timezone.trim()).getId();
		}
		catch (DateTimeException ex) {
			throw ApiException.badRequest("INVALID_TIMEZONE", "Fuso horário inválido: use um identificador como America/Sao_Paulo.");
		}
	}
}
