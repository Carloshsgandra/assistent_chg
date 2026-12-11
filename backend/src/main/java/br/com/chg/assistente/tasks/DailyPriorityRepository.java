package br.com.chg.assistente.tasks;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface DailyPriorityRepository extends JpaRepository<DailyPriority, DailyPriority.Key> {

	@Query("select p from DailyPriority p where p.key.userId = :userId and p.key.day = :day order by p.key.rank")
	List<DailyPriority> findDay(@Param("userId") UUID userId, @Param("day") LocalDate day);

	@Modifying(flushAutomatically = true, clearAutomatically = true)
	@Query("delete from DailyPriority p where p.key.userId = :userId and p.key.day = :day")
	void deleteDay(@Param("userId") UUID userId, @Param("day") LocalDate day);
}
