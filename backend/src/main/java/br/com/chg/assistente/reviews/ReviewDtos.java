package br.com.chg.assistente.reviews;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

public final class ReviewDtos {

	private ReviewDtos() {
	}

	public enum Period {
		WEEK, MONTH
	}

	/**
	 * Revisão do período montada só com dados registrados. inProgress: o período inclui hoje (números parciais).
	 * Campos null significam "sem registro" — nunca zero inventado.
	 */
	public record Review(Period period, LocalDate from, LocalDate to, boolean inProgress, Tasks tasks,
			List<HabitRate> habits, Agenda agenda, Money money, Studies studies, Health health, Mood mood,
			Decisions decisions, Goals goals, Previous previous, List<String> attention) {
	}

	public record Tasks(int completed, List<String> completedTitles, int created, int overdueNow, int openNow) {
	}

	/** scheduled: dias programados até hoje no período; done: dias cumpridos. */
	public record HabitRate(String name, int scheduled, int done, Integer percent) {
	}

	public record Agenda(int events, int eventMinutes) {
	}

	/**
	 * Valores efetivamente pagos/recebidos no período (pela data de pagamento). Na revisão mensal também o total do
	 * mês no módulo de finanças (realizado + pendente).
	 */
	public record Money(BigDecimal incomeReceived, BigDecimal expensesPaid, BigDecimal incomeMonthTotal,
			BigDecimal expensesMonthTotal, int overdueBills) {
	}

	public record Studies(int sessions, int minutes, List<String> subjects) {
	}

	public record Health(int workouts, int workoutMinutes, Integer nightsLogged, BigDecimal avgSleepHours) {
	}

	public record Mood(int entries, Double avgMood, Double avgEnergy) {
	}

	public record Decisions(int decided, int reviewed, int reviewDueNow) {
	}

	public record Goals(int active, int withoutPlan, int pastDeadline) {
	}

	/** Mesmo recorte do período anterior, para comparação. */
	public record Previous(LocalDate from, LocalDate to, int tasksCompleted, int studyMinutes, int workouts,
			BigDecimal expensesPaid) {
	}
}
