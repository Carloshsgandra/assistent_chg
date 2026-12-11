package br.com.chg.assistente.habits;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface HabitCheckRepository extends JpaRepository<HabitCheck, HabitCheck.Key> {

	@Query("select c from HabitCheck c where c.key.habitId in :habitIds and c.key.day between :from and :to")
	List<HabitCheck> findInRange(@Param("habitIds") Collection<java.util.UUID> habitIds,
			@Param("from") LocalDate from, @Param("to") LocalDate to);
}
