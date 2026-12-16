package br.com.chg.assistente.finance;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

interface ShortcutKeyRepository extends JpaRepository<ShortcutKey, UUID> {

	Optional<ShortcutKey> findByKeyHash(String keyHash);

	Optional<ShortcutKey> findByIdAndUserId(UUID id, UUID userId);

	List<ShortcutKey> findByUserIdOrderByCreatedAtAsc(UUID userId);

	long countByUserId(UUID userId);

	/** Atualização direta: usos simultâneos da mesma chave não geram conflito de versão. */
	@Modifying
	@Query("update ShortcutKey k set k.lastUsedAt = :now where k.id = :id")
	void markUsed(UUID id, Instant now);
}
