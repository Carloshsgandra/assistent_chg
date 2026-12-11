package br.com.chg.assistente.habits;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Set;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

class HabitStatsTest {

	private Habit habit(Set<DayOfWeek> days, Instant created) {
		Habit h = new Habit(UUID.randomUUID(), new HabitRequest("Treinar", null, days, false));
		ReflectionTestUtils.setField(h, "createdAt", created);
		return h;
	}

	@Test
	void streakSkipsUnscheduledDaysAndPendingToday() {
		// Seg/Qua/Sex. Hoje = sexta 2026-12-11 ainda não marcada.
		Habit h = habit(Set.of(DayOfWeek.MONDAY, DayOfWeek.WEDNESDAY, DayOfWeek.FRIDAY),
				Instant.parse("2026-11-01T12:00:00Z"));
		LocalDate today = LocalDate.of(2026, 12, 11);
		Set<LocalDate> checks = Set.of(LocalDate.of(2026, 12, 9), LocalDate.of(2026, 12, 7), LocalDate.of(2026, 12, 4));
		HabitStats stats = HabitStats.compute(h, checks, today, ZoneOffset.UTC);
		assertThat(stats.streak()).isEqualTo(3);
		// Janela de 28 dias (14/11 a 11/12): 11 dias programados até ontem, 3 cumpridos.
		assertThat(stats.scheduled()).isEqualTo(11);
		assertThat(stats.done()).isEqualTo(3);
		assertThat(stats.consistency()).isEqualTo(27);
	}

	@Test
	void missedScheduledDayBreaksStreak() {
		Habit h = habit(Set.of(DayOfWeek.values()), Instant.parse("2026-12-01T12:00:00Z"));
		LocalDate today = LocalDate.of(2026, 12, 11);
		HabitStats stats = HabitStats.compute(h, Set.of(today, LocalDate.of(2026, 12, 9)), today, ZoneOffset.UTC);
		assertThat(stats.streak()).isEqualTo(1);
	}

	@Test
	void newHabitHasNoConsistencyYet() {
		LocalDate today = LocalDate.of(2026, 12, 11);
		Habit h = habit(Set.of(DayOfWeek.FRIDAY), Instant.parse("2026-12-11T12:00:00Z"));
		HabitStats stats = HabitStats.compute(h, Set.of(), today, ZoneOffset.UTC);
		assertThat(stats.consistency()).isNull();
		assertThat(stats.streak()).isZero();
	}
}
