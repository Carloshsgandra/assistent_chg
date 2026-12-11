package br.com.chg.assistente.goals;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

public interface GoalRepository extends JpaRepository<Goal, UUID> {

	@EntityGraph(attributePaths = "milestones")
	Optional<Goal> findByIdAndUserId(UUID id, UUID userId);

	@EntityGraph(attributePaths = "milestones")
	List<Goal> findByUserIdOrderByTargetYearAscCreatedAtAsc(UUID userId);

	boolean existsByIdAndUserId(UUID id, UUID userId);
}
