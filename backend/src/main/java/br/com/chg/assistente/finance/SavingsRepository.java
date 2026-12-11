package br.com.chg.assistente.finance;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

interface SavingsRepository extends JpaRepository<Savings, UUID> {

	List<Savings> findByUserIdOrderByCreatedAtAsc(UUID userId);

	Optional<Savings> findByIdAndUserId(UUID id, UUID userId);
}
