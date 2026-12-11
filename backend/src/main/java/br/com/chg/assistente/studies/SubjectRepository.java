package br.com.chg.assistente.studies;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

interface SubjectRepository extends JpaRepository<Subject, UUID> {

	List<Subject> findByUserIdOrderByNameAsc(UUID userId);

	Optional<Subject> findByIdAndUserId(UUID id, UUID userId);

	boolean existsByUserIdAndNameIgnoreCase(UUID userId, String name);

	boolean existsByUserIdAndNameIgnoreCaseAndIdNot(UUID userId, String name, UUID id);
}
