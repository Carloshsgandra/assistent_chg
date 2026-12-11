package br.com.chg.assistente.finance;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

interface DebtRepository extends JpaRepository<Debt, UUID> {

	List<Debt> findByUserIdOrderByCreatedAtAsc(UUID userId);

	Optional<Debt> findByIdAndUserId(UUID id, UUID userId);
}
