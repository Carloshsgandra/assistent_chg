package br.com.chg.assistente.health;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

interface WorkoutRepository extends JpaRepository<Workout, UUID> {

	List<Workout> findByUserIdAndDayBetweenOrderByDayDescCreatedAtDesc(UUID userId, LocalDate from, LocalDate to);
	List<Workout> findByUserIdOrderByDayDesc(UUID userId);
	Optional<Workout> findByIdAndUserId(UUID id, UUID userId);
}
