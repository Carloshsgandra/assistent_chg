package br.com.chg.assistente.habits;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Set;

/**
 * Métricas de consistência — sem punição: mede o que foi feito nos dias planejados.
 *
 * @param scheduled dias programados na janela (desde a criação do hábito)
 * @param done      dias programados efetivamente marcados
 * @param consistency percentual 0..100, ou null se ainda não houve dia programado
 * @param streak    sequência atual de dias programados cumpridos (hoje pendente não quebra a sequência)
 */
public record HabitStats(int scheduled, int done, Integer consistency, int streak) {

	public static final int WINDOW_DAYS = 28;

	static HabitStats compute(Habit habit, Set<LocalDate> checks, LocalDate today, ZoneId zone) {
		LocalDate created = habit.getCreatedAt() == null ? today : LocalDate.ofInstant(habit.getCreatedAt(), zone);
		LocalDate start = today.minusDays(WINDOW_DAYS - 1L);
		if (created.isAfter(start)) {
			start = created;
		}
		int scheduled = 0;
		int done = 0;
		for (LocalDate d = start; !d.isAfter(today); d = d.plusDays(1)) {
			if (habit.isScheduledOn(d.getDayOfWeek())) {
				boolean checked = checks.contains(d);
				// Hoje só conta como programado depois de cumprido: o dia ainda não acabou.
				if (d.equals(today) && !checked) {
					continue;
				}
				scheduled++;
				if (checked) {
					done++;
				}
			}
		}
		int streak = 0;
		LocalDate d = today;
		if (habit.isScheduledOn(d.getDayOfWeek()) && !checks.contains(d)) {
			d = d.minusDays(1);
		}
		for (int i = 0; i < 366 && !d.isBefore(created); i++, d = d.minusDays(1)) {
			if (!habit.isScheduledOn(d.getDayOfWeek())) {
				continue;
			}
			if (!checks.contains(d)) {
				break;
			}
			streak++;
		}
		Integer consistency = scheduled == 0 ? null : (int) Math.round(done * 100.0 / scheduled);
		return new HabitStats(scheduled, done, consistency, streak);
	}
}
