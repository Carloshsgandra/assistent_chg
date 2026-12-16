package br.com.chg.assistente.finance;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

interface TransactionRepository extends JpaRepository<Transaction, UUID> {

	Optional<Transaction> findByIdAndUserId(UUID id, UUID userId);

	List<Transaction> findByUserIdAndIdIn(UUID userId, List<UUID> ids);

	Optional<Transaction> findByUserIdAndClientRef(UUID userId, String clientRef);

	List<Transaction> findByUserIdAndInstallmentGroupAndDueDateGreaterThanEqual(UUID userId, UUID installmentGroup,
			LocalDate from);

	List<Transaction> findByUserIdAndDueDateBetweenOrderByDueDateAscCreatedAtAsc(UUID userId, LocalDate from,
			LocalDate to);

	List<Transaction> findByUserIdOrderByDueDateAsc(UUID userId);

	List<Transaction> findByUserIdAndPaidDateBetween(UUID userId, LocalDate from, LocalDate to);

	/** Pendentes (não pagos) até uma data — contas a pagar/receber, incluindo atrasadas. */
	@Query("select t from Transaction t where t.userId = :userId and t.paidDate is null and t.dueDate <= :until "
			+ "order by t.dueDate, t.createdAt")
	List<Transaction> findPendingUntil(UUID userId, LocalDate until);

	List<Transaction> findByUserIdAndFixedTrueAndDueDateBetween(UUID userId, LocalDate from, LocalDate to);

	boolean existsByUserIdAndSourceIdAndDueDate(UUID userId, UUID sourceId, LocalDate dueDate);

	List<Transaction> findByUserIdAndDebtIdOrderByDueDateDesc(UUID userId, UUID debtId);
}
