package br.com.chg.assistente.goals;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public record GoalResponse(
		UUID id,
		String title,
		String description,
		String motivation,
		GoalCategory category,
		int targetYear,
		Integer targetQuarter,
		LocalDate deadline,
		String metricUnit,
		BigDecimal metricStart,
		BigDecimal metricCurrent,
		BigDecimal metricTarget,
		GoalStatus status,
		UUID imageId,
		Integer progress,
		String progressSource,
		List<MilestoneResponse> milestones,
		long openTasks,
		long doneTasks,
		boolean hasPlan,
		Instant createdAt) {

	public record MilestoneResponse(UUID id, String title, LocalDate dueDate, boolean done, Instant doneAt) {
		static MilestoneResponse of(Milestone m) {
			return new MilestoneResponse(m.getId(), m.getTitle(), m.getDueDate(), m.isDone(), m.getDoneAt());
		}
	}

	static GoalResponse of(Goal g, GoalTaskStats.Counts tasks) {
		List<MilestoneResponse> milestones = g.getMilestones().stream().map(MilestoneResponse::of).toList();
		// "Plano" = ao menos uma etapa ou tarefa real vinculada. Sem isso é desejo, não meta.
		boolean hasPlan = !milestones.isEmpty() || tasks.total() > 0;
		return new GoalResponse(g.getId(), g.getTitle(), g.getDescription(), g.getMotivation(), g.getCategory(),
				g.getTargetYear(), g.getTargetQuarter(), g.getDeadline(), g.getMetricUnit(), g.getMetricStart(),
				g.getMetricCurrent(), g.getMetricTarget(), g.getStatus(), g.getImageId(),
				g.progressPercent().orElse(null), g.progressSource(), milestones, tasks.open(), tasks.done(), hasPlan,
				g.getCreatedAt());
	}
}
