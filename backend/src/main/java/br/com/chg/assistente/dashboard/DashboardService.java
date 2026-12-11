package br.com.chg.assistente.dashboard;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import br.com.chg.assistente.dashboard.DashboardResponse.Alert;
import br.com.chg.assistente.dashboard.DashboardResponse.GoalSummary;
import br.com.chg.assistente.dashboard.DashboardResponse.HabitToday;
import br.com.chg.assistente.dashboard.DashboardResponse.Load;
import br.com.chg.assistente.dashboard.DashboardResponse.Week;
import br.com.chg.assistente.goals.GoalResponse;
import br.com.chg.assistente.goals.GoalService;
import br.com.chg.assistente.goals.GoalStatus;
import br.com.chg.assistente.habits.HabitResponse;
import br.com.chg.assistente.habits.HabitService;
import br.com.chg.assistente.planning.EventResponses.Occurrence;
import br.com.chg.assistente.planning.EventService;
import br.com.chg.assistente.tasks.TaskResponse;
import br.com.chg.assistente.tasks.TaskService;
import br.com.chg.assistente.tasks.TaskView;
import br.com.chg.assistente.users.UserService;

@Service
public class DashboardService {

	/** Acima disso o dia provavelmente não cabe: compromissos + tarefas sem contar deslocamento e descanso. */
	static final int OVERLOAD_MINUTES = 10 * 60;
	private static final int LIST_LIMIT = 8;

	private final UserService users;
	private final TaskService tasks;
	private final EventService events;
	private final HabitService habits;
	private final GoalService goals;
	private final Clock clock;
	private final List<AlertSource> alertSources;

	public DashboardService(UserService users, TaskService tasks, EventService events, HabitService habits,
			GoalService goals, Clock clock, List<AlertSource> alertSources) {
		this.users = users;
		this.tasks = tasks;
		this.events = events;
		this.habits = habits;
		this.goals = goals;
		this.clock = clock;
		this.alertSources = alertSources;
	}

	@Transactional(readOnly = true)
	public DashboardResponse today(UUID userId) {
		LocalDate today = users.today(userId);

		List<Occurrence> todayEvents = events.occurrences(userId, today, today);
		List<TaskResponse> priorities = tasks.priorities(userId, today);
		List<TaskResponse> todayTasks = tasks.list(userId, TaskView.TODAY, null);
		List<TaskResponse> overdue = tasks.list(userId, TaskView.OVERDUE, null);
		List<TaskResponse> open = tasks.list(userId, TaskView.OPEN, null);
		List<HabitResponse> habitList = habits.list(userId, today, today, false);
		List<GoalResponse> activeGoals = goals.list(userId, null, GoalStatus.ACTIVE);

		Set<UUID> priorityIds = new HashSet<>();
		priorities.forEach(p -> priorityIds.add(p.id()));
		List<TaskResponse> todayWithoutPriorities = todayTasks.stream().filter(t -> !priorityIds.contains(t.id())).toList();

		Load load = load(todayEvents, priorities, todayWithoutPriorities);

		List<HabitToday> habitsToday = habitList.stream()
			.filter(HabitResponse::scheduledToday)
			.map(h -> new HabitToday(h.id(), h.name(), h.doneToday(), h.stats().streak()))
			.toList();
		List<Integer> consistencies = habitList.stream()
			.map(h -> h.stats().consistency())
			.filter(Objects::nonNull)
			.toList();
		Integer habitConsistency = consistencies.isEmpty() ? null
				: (int) Math.round(consistencies.stream().mapToInt(Integer::intValue).average().orElse(0));

		long completed7d = tasks.completedSince(userId, Instant.now(clock).minus(Duration.ofDays(7)));

		List<GoalSummary> goalSummaries = activeGoals.stream()
			.map(g -> new GoalSummary(g.id(), g.title(), g.category(), g.progress(), g.hasPlan(), g.deadline(),
					g.imageId()))
			.limit(6)
			.toList();

		List<Alert> alerts = alerts(today, overdue.size(), open.size(), priorities.size(), load, activeGoals);
		alertSources.forEach(source -> alerts.addAll(source.alerts(userId, today)));

		return new DashboardResponse(today, todayEvents, priorities,
				todayWithoutPriorities.stream().limit(LIST_LIMIT).toList(), todayWithoutPriorities.size(),
				overdue.stream().limit(5).toList(), overdue.size(), habitsToday, goalSummaries, load,
				new Week(completed7d, habitConsistency, open.size()), alerts);
	}

	static Load load(List<Occurrence> events, List<TaskResponse> priorities, List<TaskResponse> others) {
		int eventMinutes = events.stream().mapToInt(Occurrence::durationMinutes).sum();
		List<TaskResponse> dayTasks = new ArrayList<>(priorities);
		dayTasks.addAll(others);
		int taskMinutes = dayTasks.stream()
			.map(TaskResponse::estimateMinutes)
			.filter(Objects::nonNull)
			.mapToInt(Integer::intValue)
			.sum();
		int withoutEstimate = (int) dayTasks.stream().filter(t -> t.estimateMinutes() == null).count();
		return new Load(eventMinutes, taskMinutes, withoutEstimate);
	}

	static List<Alert> alerts(LocalDate today, int overdue, int open, int priorities, Load load,
			List<GoalResponse> activeGoals) {
		List<Alert> alerts = new ArrayList<>();
		if (overdue > 0) {
			alerts.add(new Alert("OVERDUE_TASKS", "WARNING",
					overdue == 1 ? "1 tarefa está atrasada. Faça, reagende ou descarte — não deixe acumulando."
							: overdue + " tarefas estão atrasadas. Faça, reagende ou descarte — não deixe acumulando.",
					"/tarefas?visao=OVERDUE"));
		}
		if (load.totalMinutes() > OVERLOAD_MINUTES) {
			alerts.add(new Alert("OVERLOADED_DAY", "WARNING",
					"Seu dia soma " + formatHours(load.totalMinutes())
							+ " entre compromissos e tarefas estimadas. Isso não cabe com descanso: corte ou adie algo.",
					"/tarefas?visao=TODAY"));
		}
		if (priorities == 0 && open > 0) {
			alerts.add(new Alert("NO_PRIORITIES", "INFO",
					"Nenhuma prioridade definida para hoje. Escolha até três tarefas que realmente importam.",
					"/tarefas?visao=TODAY"));
		}
		long withoutPlan = activeGoals.stream().filter(g -> !g.hasPlan()).count();
		if (withoutPlan > 0) {
			alerts.add(new Alert("GOALS_WITHOUT_PLAN", "WARNING",
					(withoutPlan == 1 ? "1 objetivo não tem" : withoutPlan + " objetivos não têm")
							+ " etapas nem tarefas. Sem ação concreta, é só um desejo.",
					"/metas"));
		}
		long lateGoals = activeGoals.stream()
			.filter(g -> g.deadline() != null && g.deadline().isBefore(today))
			.count();
		if (lateGoals > 0) {
			alerts.add(new Alert("GOALS_PAST_DEADLINE", "WARNING",
					(lateGoals == 1 ? "1 objetivo passou" : lateGoals + " objetivos passaram")
							+ " do prazo ainda ativos. Revise: ajustar o prazo ou encerrar é melhor que ignorar.",
					"/metas"));
		}
		return alerts;
	}

	private static String formatHours(int minutes) {
		int h = minutes / 60;
		int m = minutes % 60;
		return m == 0 ? h + "h" : h + "h" + String.format("%02d", m);
	}
}
