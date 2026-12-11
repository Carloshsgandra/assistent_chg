package br.com.chg.assistente.tasks;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;

import org.junit.jupiter.api.Test;

class RecurrenceTest {

	@Test
	void nextDates() {
		LocalDate friday = LocalDate.of(2026, 12, 11);
		assertThat(Recurrence.DAILY.next(friday)).isEqualTo("2026-12-12");
		assertThat(Recurrence.WEEKDAYS.next(friday)).isEqualTo("2026-12-14");
		assertThat(Recurrence.WEEKLY.next(friday)).isEqualTo("2026-12-18");
		assertThat(Recurrence.MONTHLY.next(LocalDate.of(2027, 1, 31))).isEqualTo("2027-02-28");
	}
}
