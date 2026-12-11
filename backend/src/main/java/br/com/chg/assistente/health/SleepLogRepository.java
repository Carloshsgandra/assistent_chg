package br.com.chg.assistente.health;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

interface SleepLogRepository extends JpaRepository<SleepLog, UUID> {

	List<SleepLog> findByUserIdAndDayBetweenOrderByDayDesc(UUID userId, LocalDate from, LocalDate to);
	List<SleepLog> findByUserIdOrderByDayDesc(UUID userId);
	Optional<SleepLog> findByUserIdAndDay(UUID userId, LocalDate day);
	Optional<SleepLog> findByIdAndUserId(UUID id, UUID userId);
}
