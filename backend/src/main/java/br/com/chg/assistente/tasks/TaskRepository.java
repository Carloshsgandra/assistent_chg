package br.com.chg.assistente.tasks;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface TaskRepository extends JpaRepository<Task, UUID> {

	Optional<Task> findByIdAndUserId(UUID id, UUID userId);

	List<Task> findByUserIdAndStatus(UUID userId, TaskStatus status);

	List<Task> findByUserIdAndStatusOrderByCompletedAtDesc(UUID userId, TaskStatus status, Pageable page);

	List<Task> findByUserIdAndGoalIdOrderByCreatedAtAsc(UUID userId, UUID goalId);

	List<Task> findByUserId(UUID userId);

	List<Task> findByUserIdAndIdIn(UUID userId, Collection<UUID> ids);

	long countByUserIdAndStatusAndCompletedAtGreaterThanEqual(UUID userId, TaskStatus status, Instant since);

	@Query("select t.goalId, t.status, count(t) from Task t where t.userId = :userId and t.goalId in :goalIds and t.status <> br.com.chg.assistente.tasks.TaskStatus.CANCELED group by t.goalId, t.status")
	List<Object[]> countByGoal(@Param("userId") UUID userId, @Param("goalIds") Collection<UUID> goalIds);
}
