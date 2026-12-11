package br.com.chg.assistente.decisions;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

interface DecisionRepository extends JpaRepository<Decision, UUID> {

	List<Decision> findByUserIdOrderByCreatedAtDesc(UUID userId);

	Optional<Decision> findByIdAndUserId(UUID id, UUID userId);
}
