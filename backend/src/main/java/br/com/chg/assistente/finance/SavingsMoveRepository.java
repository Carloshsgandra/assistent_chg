package br.com.chg.assistente.finance;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

interface SavingsMoveRepository extends JpaRepository<SavingsMove, UUID> {

	List<SavingsMove> findBySavingsIdInOrderByDayDescCreatedAtDesc(Collection<UUID> savingsIds);

	Optional<SavingsMove> findByIdAndSavingsId(UUID id, UUID savingsId);
}
