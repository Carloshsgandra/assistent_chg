package br.com.chg.assistente.telegram;

import java.time.Instant;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;

import br.com.chg.assistente.shared.domain.OwnedEntity;

/** Código de pareamento de uso único. Só o hash SHA-256 é guardado. */
@Entity
@Table(name = "telegram_pairing_codes")
class PairingCode extends OwnedEntity {

	@Column(name = "code_hash", nullable = false, length = 64)
	private String codeHash;

	@Column(name = "expires_at", nullable = false)
	private Instant expiresAt;

	protected PairingCode() {
	}

	PairingCode(UUID userId, String codeHash, Instant expiresAt) {
		super(userId);
		this.codeHash = codeHash;
		this.expiresAt = expiresAt;
	}

	Instant getExpiresAt() {
		return expiresAt;
	}
}
