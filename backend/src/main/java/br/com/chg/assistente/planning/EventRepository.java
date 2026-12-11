package br.com.chg.assistente.planning;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface EventRepository extends JpaRepository<Event, UUID> {

	Optional<Event> findByIdAndUserId(UUID id, UUID userId);

	List<Event> findByUserId(UUID userId);

	/** Candidatos a ter ocorrências no intervalo; a expansão final é feita em memória. */
	@Query("""
			select e from Event e where e.userId = :userId and e.startDate <= :to
			  and ((e.repeatDays = 0 and e.startDate >= :from)
			    or (e.repeatDays <> 0 and (e.repeatUntil is null or e.repeatUntil >= :from)))
			""")
	List<Event> findCandidates(@Param("userId") UUID userId, @Param("from") LocalDate from, @Param("to") LocalDate to);
}
