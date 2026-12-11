package br.com.chg.assistente.career;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

interface CareerEntryRepository extends JpaRepository<CareerEntry, UUID> {

	List<CareerEntry> findByUserIdOrderByCreatedAtDesc(UUID userId);
	Optional<CareerEntry> findByIdAndUserId(UUID id, UUID userId);
}
