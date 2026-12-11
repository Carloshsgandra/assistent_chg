package br.com.chg.assistente.finance;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

interface BudgetRepository extends JpaRepository<Budget, Budget.Key> {

	@Query("select b from Budget b where b.userId = :userId and b.key.month = :month")
	List<Budget> findMonth(UUID userId, LocalDate month);

	@Modifying
	@Query("delete from Budget b where b.userId = :userId and b.key.month = :month")
	void deleteMonth(UUID userId, LocalDate month);

	List<Budget> findByUserId(UUID userId);
}
