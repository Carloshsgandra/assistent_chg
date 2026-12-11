package br.com.chg.assistente.tasks;

import java.time.DayOfWeek;
import java.time.LocalDate;

/** Repetição de tarefas: ao concluir, a próxima ocorrência é criada a partir da data de referência. */
public enum Recurrence {
	NONE, DAILY, WEEKDAYS, WEEKLY, MONTHLY;

	public LocalDate next(LocalDate from) {
		return switch (this) {
			case NONE -> from;
			case DAILY -> from.plusDays(1);
			case WEEKLY -> from.plusWeeks(1);
			case MONTHLY -> from.plusMonths(1);
			case WEEKDAYS -> {
				LocalDate d = from.plusDays(1);
				while (d.getDayOfWeek() == DayOfWeek.SATURDAY || d.getDayOfWeek() == DayOfWeek.SUNDAY) {
					d = d.plusDays(1);
				}
				yield d;
			}
		};
	}
}
