package br.com.chg.assistente.studies;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

interface StudySessionRepository extends JpaRepository<StudySession, UUID> {

	List<StudySession> findByUserIdAndDayBetweenOrderByDayDescCreatedAtDesc(UUID userId, LocalDate from, LocalDate to);

	List<StudySession> findByUserIdOrderByDayDesc(UUID userId);

	Optional<StudySession> findByIdAndUserId(UUID id, UUID userId);
}
