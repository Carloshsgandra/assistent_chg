package br.com.chg.assistente.reports;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;

public final class ReportDtos {

	private ReportDtos() {
	}

	/** Uma semana (segunda a domingo). Médias nulas = nenhum registro na semana. */
	public record WeekPoint(LocalDate weekStart, int tasksCompleted, int studyMinutes, int workouts,
			BigDecimal avgSleepHours, BigDecimal avgMood, BigDecimal avgEnergy, BigDecimal expensesPaid,
			BigDecimal incomeReceived) {
	}

	public record Trends(LocalDate from, LocalDate to, List<WeekPoint> weeks) {
	}

	/** values: um valor por mês (total do mês: pago pelo efetivo + pendente pelo previsto). */
	public record CategorySeries(String category, List<BigDecimal> values, BigDecimal total) {
	}

	public record FinanceReport(List<YearMonth> months, List<BigDecimal> expenses, List<BigDecimal> incomes,
			List<CategorySeries> categories) {
	}

	public record Group(String label, int days, BigDecimal average) {
	}

	/** Associação observada nos registros, nunca causa. Só aparece com amostra mínima nos dois grupos. */
	public record Pattern(String key, String title, String metric, Group withCondition, Group withoutCondition,
			BigDecimal difference) {
	}

	public record Patterns(LocalDate from, LocalDate to, int minDaysPerGroup, List<Pattern> found,
			List<String> insufficient, String note) {
	}
}
