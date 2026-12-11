package br.com.chg.assistente.studies;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

interface AssessmentRepository extends JpaRepository<Assessment, UUID> {

	List<Assessment> findByUserIdOrderByDueDateAsc(UUID userId);

	Optional<Assessment> findByIdAndUserId(UUID id, UUID userId);
}
