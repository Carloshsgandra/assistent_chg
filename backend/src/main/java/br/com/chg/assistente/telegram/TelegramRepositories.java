package br.com.chg.assistente.telegram;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

interface TelegramLinkRepository extends JpaRepository<TelegramLink, UUID> {

	Optional<TelegramLink> findByUserId(UUID userId);

	Optional<TelegramLink> findByChatId(long chatId);

	List<TelegramLink> findByNotifyDailyTrue();
}

interface PairingCodeRepository extends JpaRepository<PairingCode, UUID> {

	Optional<PairingCode> findByCodeHash(String codeHash);

	@Modifying
	@Query("delete from PairingCode p where p.userId = :userId")
	void deleteByUserId(UUID userId);

	@Modifying
	@Query("delete from PairingCode p where p.expiresAt < :now")
	int deleteExpired(Instant now);
}
