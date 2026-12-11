package br.com.chg.assistente.shared.domain;

import java.time.DayOfWeek;
import java.util.Collection;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;

/** Conjunto de dias da semana codificado em bits: segunda = 1, terça = 2, … domingo = 64. */
public final class Weekdays {

	public static final int ALL = 127;

	private Weekdays() {
	}

	public static int toMask(Collection<DayOfWeek> days) {
		int mask = 0;
		if (days != null) {
			for (DayOfWeek day : days) {
				mask |= bit(day);
			}
		}
		return mask;
	}

	public static List<DayOfWeek> fromMask(int mask) {
		Set<DayOfWeek> days = EnumSet.noneOf(DayOfWeek.class);
		for (DayOfWeek day : DayOfWeek.values()) {
			if ((mask & bit(day)) != 0) {
				days.add(day);
			}
		}
		return List.copyOf(days);
	}

	public static boolean contains(int mask, DayOfWeek day) {
		return (mask & bit(day)) != 0;
	}

	private static int bit(DayOfWeek day) {
		return 1 << (day.getValue() - 1);
	}
}
