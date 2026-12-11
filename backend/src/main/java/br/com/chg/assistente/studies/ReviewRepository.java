package br.com.chg.assistente.studies;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

interface ReviewRepository extends JpaRepository<Review, UUID> {

	@Query("select r from Review r where r.userId = :userId and r.doneAt is null and r.dueDate <= :until order by r.dueDate")
	List<Review> findPendingUntil(UUID userId, LocalDate until);

	List<Review> findBySessionIdInAndDoneAtIsNull(Collection<UUID> sessionIds);

	List<Review> findByUserId(UUID userId);

	Optional<Review> findByIdAndUserId(UUID id, UUID userId);
}
