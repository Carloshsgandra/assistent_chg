package br.com.chg.assistente.career;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

interface SalaryRecordRepository extends JpaRepository<SalaryRecord, UUID> {

	List<SalaryRecord> findByUserIdOrderByDayDescCreatedAtDesc(UUID userId);
	Optional<SalaryRecord> findByIdAndUserId(UUID id, UUID userId);
}
