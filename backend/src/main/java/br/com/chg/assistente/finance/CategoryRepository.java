package br.com.chg.assistente.finance;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;

interface CategoryRepository extends JpaRepository<Category, UUID> {

	List<Category> findByUserIdOrderByKindAscNameAsc(UUID userId);

	Optional<Category> findByIdAndUserId(UUID id, UUID userId);

	boolean existsByUserIdAndKindAndNameIgnoreCase(UUID userId, FinKind kind, String name);

	boolean existsByUserIdAndKindAndNameIgnoreCaseAndIdNot(UUID userId, FinKind kind, String name, UUID id);

	long countByUserId(UUID userId);
}
