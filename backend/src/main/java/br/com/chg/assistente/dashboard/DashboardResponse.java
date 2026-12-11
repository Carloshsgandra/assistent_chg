package br.com.chg.assistente.dashboard;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import br.com.chg.assistente.goals.GoalCategory;
import br.com.chg.assistente.planning.EventResponses.Occurrence;
import br.com.chg.assistente.tasks.TaskResponse;

/** Visão do dia montada exclusivamente com dados registrados pelo usuário. */
public record DashboardResponse(
		LocalDate date,
		List<Occurrence> events,
		List<TaskResponse> priorities,
		List<TaskResponse> todayTasks,
		int todayTasksTotal,
		List<TaskResponse> overdueTasks,
		int overdueTotal,
		List<HabitToday> habits,
		List<GoalSummary> goals,
		Load load,
		Week week,
		List<Alert> alerts) {

	public record HabitToday(UUID id, String name, boolean done, int streak) {
	}

	public record GoalSummary(UUID id, String title, GoalCategory category, Integer progress, boolean hasPlan,
			LocalDate deadline, UUID imageId) {
	}

	/** Carga do dia em minutos: compromissos com horário + estimativas das tarefas do dia. */
	public record Load(int eventMinutes, int taskMinutes, int tasksWithoutEstimate) {
		public int totalMinutes() {
			return eventMinutes + taskMinutes;
		}
	}

	/** Últimos 7 dias. habitConsistency é a média das consistências (4 semanas) dos hábitos ativos. */
	public record Week(long tasksCompleted, Integer habitConsistency, int openTasks) {
	}

	/** Alerta objetivo com ação sugerida. severity: INFO | WARNING. */
	public record Alert(String code, String severity, String message, String link) {
	}
}
