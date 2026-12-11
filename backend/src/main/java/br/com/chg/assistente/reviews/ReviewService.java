package br.com.chg.assistente.reviews;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import br.com.chg.assistente.decisions.DecisionDtos.DecisionResponse;
import br.com.chg.assistente.decisions.DecisionService;
import br.com.chg.assistente.finance.FinKind;
import br.com.chg.assistente.finance.FinanceDtos.Summary;
import br.com.chg.assistente.finance.FinanceDtos.TransactionResponse;
import br.com.chg.assistente.finance.FinanceSummaryService;
import br.com.chg.assistente.finance.TransactionService;
import br.com.chg.assistente.goals.GoalResponse;
import br.com.chg.assistente.goals.GoalService;
import br.com.chg.assistente.goals.GoalStatus;
import br.com.chg.assistente.habits.HabitResponse;
import br.com.chg.assistente.habits.HabitService;
import br.com.chg.assistente.health.HealthDtos.SleepResponse;
import br.com.chg.assistente.health.HealthDtos.WorkoutResponse;
import br.com.chg.assistente.health.HealthService;
import br.com.chg.assistente.journal.JournalDtos.EntryResponse;
import br.com.chg.assistente.journal.JournalService;
import br.com.chg.assistente.planning.EventResponses.Occurrence;
import br.com.chg.assistente.planning.EventService;
import br.com.chg.assistente.reviews.ReviewDtos.Agenda;
import br.com.chg.assistente.reviews.ReviewDtos.Decisions;
import br.com.chg.assistente.reviews.ReviewDtos.Goals;
import br.com.chg.assistente.reviews.ReviewDtos.HabitRate;
import br.com.chg.assistente.reviews.ReviewDtos.Health;
import br.com.chg.assistente.reviews.ReviewDtos.Money;
import br.com.chg.assistente.reviews.ReviewDtos.Mood;
import br.com.chg.assistente.reviews.ReviewDtos.Period;
import br.com.chg.assistente.reviews.ReviewDtos.Previous;
import br.com.chg.assistente.reviews.ReviewDtos.Review;
import br.com.chg.assistente.reviews.ReviewDtos.Studies;
import br.com.chg.assistente.reviews.ReviewDtos.Tasks;
import br.com.chg.assistente.shared.web.ApiException;
import br.com.chg.assistente.studies.StudyDtos.SessionResponse;
import br.com.chg.assistente.studies.SessionService;
import br.com.chg.assistente.tasks.TaskResponse;
import br.com.chg.assistente.tasks.TaskService;
import br.com.chg.assistente.tasks.TaskStatus;
import br.com.chg.assistente.users.UserService;

/**
 * Revisão semanal/mensal determinística: só soma e compara o que foi registrado. A interpretação fica com o
 * usuário (ou com o assistente, que recebe estes números como fatos).
 */
@Service
public class ReviewService {

	private final UserService users;
	private final TaskService tasks;
	private final HabitService habits;
	private final EventService events;
	private final TransactionService transactions;
	private final FinanceSummaryService financeSummary;
	private final SessionService studySessions;
	private final HealthService health;
	private final JournalService journal;
	private final DecisionService decisions;
	private final GoalService goals;

	ReviewService(UserService users, TaskService tasks, HabitService habits, EventService events,
			TransactionService transactions, FinanceSummaryService financeSummary, SessionService studySessions,
			HealthService health, JournalService journal, DecisionService decisions, GoalService goals) {
		this.users = users;
		this.tasks = tasks;
		this.habits = habits;
		this.events = events;
		this.transactions = transactions;
		this.financeSummary = financeSummary;
		this.studySessions = studySessions;
		this.health = health;
		this.journal = journal;
		this.decisions = decisions;
		this.goals = goals;
	}

	static LocalDate[] range(Period period, LocalDate date) {
		return switch (period) {
			case WEEK -> {
				LocalDate from = date.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
				yield new LocalDate[] { from, from.plusDays(6) };
			}
			case MONTH -> new LocalDate[] { date.withDayOfMonth(1), date.with(TemporalAdjusters.lastDayOfMonth()) };
		};
	}

	@Transactional(readOnly = true)
	public Review review(UUID userId, Period period, LocalDate date) {
		LocalDate today = users.today(userId);
		LocalDate ref = date == null ? today : date;
		if (ref.isAfter(today)) {
			throw ApiException.badRequest("FUTURE_PERIOD", "Só é possível revisar períodos que já começaram.");
		}
		LocalDate[] r = range(period, ref);
		LocalDate from = r[0];
		LocalDate to = r[1];
		boolean inProgress = !today.isAfter(to);
		ZoneId zone = users.zone(userId);

		List<TaskResponse> allTasks = tasks.all(userId);
		List<TaskResponse> done = allTasks.stream()
			.filter(t -> t.status() == TaskStatus.DONE && t.completedAt() != null
					&& within(t.completedAt().atZone(zone).toLocalDate(), from, to))
			.toList();
		int created = (int) allTasks.stream()
			.filter(t -> t.createdAt() != null && within(t.createdAt().atZone(zone).toLocalDate(), from, to))
			.count();
		int overdueNow = (int) allTasks.stream().filter(TaskResponse::overdue).count();
		int openNow = (int) allTasks.stream().filter(t -> t.status() == TaskStatus.OPEN).count();
		Tasks taskStats = new Tasks(done.size(), done.stream().map(TaskResponse::title).limit(15).toList(), created,
				overdueNow, openNow);

		LocalDate until = inProgress ? today : to;
		List<HabitRate> habitRates = habits.list(userId, from, to, false)
			.stream()
			.map(h -> habitRate(h, from, until, today))
			.toList();

		List<Occurrence> occ = events.occurrences(userId, from, to);
		Agenda agenda = new Agenda(occ.size(), occ.stream().mapToInt(Occurrence::durationMinutes).sum());

		Money money = money(userId, period, from, to);

		List<SessionResponse> sessions = studySessions.list(userId, from, to, null);
		Studies studies = new Studies(sessions.size(), sessions.stream().mapToInt(SessionResponse::minutes).sum(),
				List.copyOf(new LinkedHashSet<>(sessions.stream().map(SessionResponse::subjectName).toList())));

		List<WorkoutResponse> workouts = health.workouts(userId, from, to);
		List<SleepResponse> sleep = health.sleep(userId, from, to);
		BigDecimal avgSleep = sleep.isEmpty() ? null
				: sleep.stream()
					.map(SleepResponse::hours)
					.reduce(BigDecimal.ZERO, BigDecimal::add)
					.divide(BigDecimal.valueOf(sleep.size()), 2, RoundingMode.HALF_UP);
		Health healthStats = new Health(workouts.size(), workouts.stream().mapToInt(WorkoutResponse::minutes).sum(),
				sleep.size(), avgSleep);

		List<EntryResponse> entries = journal.list(userId, from, to, null, null);
		Mood mood = new Mood(entries.size(), avg(entries.stream().map(EntryResponse::mood).toList()),
				avg(entries.stream().map(EntryResponse::energy).toList()));

		List<DecisionResponse> allDecisions = decisions.list(userId, null);
		Decisions decisionStats = new Decisions(
				(int) allDecisions.stream().filter(d -> d.decidedOn() != null && within(d.decidedOn(), from, to)).count(),
				(int) allDecisions.stream()
					.filter(d -> d.status() == br.com.chg.assistente.decisions.DecisionDtos.Status.REVIEWED
							&& d.reviewDate() != null && within(d.reviewDate(), from, to))
					.count(),
				(int) allDecisions.stream().filter(DecisionResponse::reviewDue).count());

		List<GoalResponse> active = goals.list(userId, null, GoalStatus.ACTIVE);
		Goals goalStats = new Goals(active.size(), (int) active.stream().filter(g -> !g.hasPlan()).count(),
				(int) active.stream().filter(g -> g.deadline() != null && g.deadline().isBefore(today)).count());

		Previous previous = previous(userId, period, from, zone, allTasks);

		return new Review(period, from, to, inProgress, taskStats, habitRates, agenda, money, studies, healthStats,
				mood, decisionStats, goalStats, previous,
				attention(taskStats, habitRates, money, goalStats, decisionStats, healthStats));
	}

	private Money money(UUID userId, Period period, LocalDate from, LocalDate to) {
		List<TransactionResponse> txs = new ArrayList<>();
		for (YearMonth m = YearMonth.from(from); !m.isAfter(YearMonth.from(to)); m = m.plusMonths(1)) {
			txs.addAll(transactions.list(userId, m, null, null, null));
		}
		BigDecimal received = sumPaid(txs, FinKind.INCOME, from, to);
		BigDecimal paid = sumPaid(txs, FinKind.EXPENSE, from, to);
		int overdue = (int) txs.stream().filter(t -> "OVERDUE".equals(t.status())).count();
		if (period == Period.MONTH) {
			Summary s = financeSummary.summary(userId, YearMonth.from(from));
			return new Money(received, paid, s.income().total(), s.expense().total(), overdue);
		}
		return new Money(received, paid, null, null, overdue);
	}

	private static BigDecimal sumPaid(List<TransactionResponse> txs, FinKind kind, LocalDate from, LocalDate to) {
		return txs.stream()
			.filter(t -> t.kind() == kind && t.paidDate() != null && within(t.paidDate(), from, to))
			.map(t -> t.paidAmount() != null ? t.paidAmount() : t.amount())
			.reduce(BigDecimal.ZERO, BigDecimal::add);
	}

	private Previous previous(UUID userId, Period period, LocalDate from, ZoneId zone, List<TaskResponse> allTasks) {
		LocalDate[] p = range(period, from.minusDays(1));
		LocalDate pf = p[0];
		LocalDate pt = p[1];
		int completed = (int) allTasks.stream()
			.filter(t -> t.status() == TaskStatus.DONE && t.completedAt() != null
					&& within(t.completedAt().atZone(zone).toLocalDate(), pf, pt))
			.count();
		int minutes = studySessions.list(userId, pf, pt, null).stream().mapToInt(SessionResponse::minutes).sum();
		int workouts = health.workouts(userId, pf, pt).size();
		List<TransactionResponse> txs = new ArrayList<>();
		for (YearMonth m = YearMonth.from(pf); !m.isAfter(YearMonth.from(pt)); m = m.plusMonths(1)) {
			txs.addAll(transactions.list(userId, m, null, null, null));
		}
		return new Previous(pf, pt, completed, minutes, workouts, sumPaid(txs, FinKind.EXPENSE, pf, pt));
	}

	static HabitRate habitRate(HabitResponse h, LocalDate from, LocalDate until, LocalDate today) {
		int scheduled = 0;
		int done = 0;
		for (LocalDate d = from; !d.isAfter(until); d = d.plusDays(1)) {
			if (!h.days().contains(d.getDayOfWeek())) {
				continue;
			}
			boolean checked = h.checks().contains(d);
			if (d.equals(today) && !checked) {
				continue; // o dia ainda não acabou
			}
			scheduled++;
			if (checked) {
				done++;
			}
		}
		Integer percent = scheduled == 0 ? null : (int) Math.round(100.0 * done / scheduled);
		return new HabitRate(h.name(), scheduled, done, percent);
	}

	/** Pontos objetivos que pedem atenção. Sem julgamento além dos números. */
	static List<String> attention(Tasks t, List<HabitRate> habitRates, Money money, Goals g, Decisions d, Health h) {
		List<String> out = new ArrayList<>();
		if (t.overdueNow() > 0) {
			out.add(t.overdueNow() + (t.overdueNow() == 1 ? " tarefa atrasada" : " tarefas atrasadas") + " agora.");
		}
		if (t.created() > t.completed() && t.created() - t.completed() >= 5) {
			out.add("Entraram " + t.created() + " tarefas e saíram " + t.completed()
					+ ": a lista está crescendo mais rápido do que anda.");
		}
		habitRates.stream()
			.filter(r -> r.percent() != null && r.percent() < 50 && r.scheduled() >= 3)
			.forEach(r -> out.add("Hábito \"" + r.name() + "\" cumprido em " + r.done() + " de " + r.scheduled()
					+ " dias programados."));
		if (money.overdueBills() > 0) {
			out.add(money.overdueBills() + (money.overdueBills() == 1 ? " conta vencida" : " contas vencidas")
					+ " sem pagamento registrado.");
		}
		if (money.expensesMonthTotal() != null && money.incomeMonthTotal() != null
				&& money.incomeMonthTotal().signum() > 0
				&& money.expensesMonthTotal().compareTo(money.incomeMonthTotal()) > 0) {
			out.add("Despesas do mês (pagas + a pagar) superam as receitas registradas.");
		}
		if (g.withoutPlan() > 0) {
			out.add(g.withoutPlan() + (g.withoutPlan() == 1 ? " objetivo ativo sem plano." : " objetivos ativos sem plano."));
		}
		if (g.pastDeadline() > 0) {
			out.add(g.pastDeadline() + (g.pastDeadline() == 1 ? " objetivo passou do prazo." : " objetivos passaram do prazo."));
		}
		if (d.reviewDueNow() > 0) {
			out.add(d.reviewDueNow() + (d.reviewDueNow() == 1 ? " decisão aguardando revisão." : " decisões aguardando revisão."));
		}
		return out;
	}

	private static boolean within(LocalDate d, LocalDate from, LocalDate to) {
		return !d.isBefore(from) && !d.isAfter(to);
	}

	private static Double avg(List<Integer> values) {
		List<Integer> v = values.stream().filter(Objects::nonNull).toList();
		if (v.isEmpty()) {
			return null;
		}
		return Math.round(v.stream().mapToInt(Integer::intValue).average().orElse(0) * 10) / 10.0;
	}
}
