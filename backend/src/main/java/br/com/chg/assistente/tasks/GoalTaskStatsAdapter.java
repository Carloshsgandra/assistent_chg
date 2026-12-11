package br.com.chg.assistente.tasks;

import java.util.Collection;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

import org.springframework.stereotype.Component;

import br.com.chg.assistente.goals.GoalTaskStats;

@Component
class GoalTaskStatsAdapter implements GoalTaskStats {

	private final TaskRepository tasks;

	GoalTaskStatsAdapter(TaskRepository tasks) {
		this.tasks = tasks;
	}

	@Override
	public Map<UUID, Counts> countByGoal(UUID userId, Collection<UUID> goalIds) {
		Map<UUID, Counts> result = new HashMap<>();
		if (goalIds.isEmpty()) {
			return result;
		}
		for (Object[] row : tasks.countByGoal(userId, goalIds)) {
			UUID goalId = (UUID) row[0];
			TaskStatus status = (TaskStatus) row[1];
			long count = (Long) row[2];
			Counts current = result.getOrDefault(goalId, Counts.NONE);
			result.put(goalId, status == TaskStatus.DONE ? new Counts(current.open(), current.done() + count)
					: new Counts(current.open() + count, current.done()));
		}
		return result;
	}
}
