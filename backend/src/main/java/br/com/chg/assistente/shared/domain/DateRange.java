package br.com.chg.assistente.shared.domain;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;

import br.com.chg.assistente.shared.web.ApiException;

/** Intervalo fechado de datas validado (início ≤ fim, tamanho máximo). */
public record DateRange(LocalDate from, LocalDate to) {

	public static DateRange of(LocalDate from, LocalDate to, int maxDays) {
		if (from == null || to == null) {
			throw ApiException.badRequest("INVALID_RANGE", "Informe as datas inicial e final.");
		}
		if (to.isBefore(from)) {
			throw ApiException.badRequest("INVALID_RANGE", "A data final deve ser igual ou posterior à inicial.");
		}
		if (ChronoUnit.DAYS.between(from, to) >= maxDays) {
			throw ApiException.badRequest("INVALID_RANGE", "Intervalo máximo de " + maxDays + " dias.");
		}
		return new DateRange(from, to);
	}

	public boolean contains(LocalDate date) {
		return !date.isBefore(from) && !date.isAfter(to);
	}
}
