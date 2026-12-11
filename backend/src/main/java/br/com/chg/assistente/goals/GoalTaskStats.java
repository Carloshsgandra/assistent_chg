package br.com.chg.assistente.goals;

import java.util.Collection;
import java.util.Map;
import java.util.UUID;

/**
 * Contagem de tarefas vinculadas a objetivos. Implementada pelo módulo de tarefas (inversão de dependência:
 * metas não conhecem tarefas diretamente).
 */
public interface GoalTaskStats {

	record Counts(long open, long done) {
		public static final Counts NONE = new Counts(0, 0);

		public long total() {
			return open + done;
		}
	}

	Map<UUID, Counts> countByGoal(UUID userId, Collection<UUID> goalIds);
}
