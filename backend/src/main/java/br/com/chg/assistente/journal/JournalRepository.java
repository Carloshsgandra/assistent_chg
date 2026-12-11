package br.com.chg.assistente.journal;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

interface JournalRepository extends JpaRepository<JournalEntry, UUID> {

	List<JournalEntry> findByUserIdAndDayBetweenOrderByDayDescCreatedAtDesc(UUID userId, LocalDate from, LocalDate to);

	List<JournalEntry> findByUserIdOrderByDayDescCreatedAtDesc(UUID userId);

	Optional<JournalEntry> findByIdAndUserId(UUID id, UUID userId);
}
