package br.com.chg.assistente.finance;

import java.time.Instant;
import java.util.UUID;

import br.com.chg.assistente.shared.domain.OwnedEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;

/** Chave de acesso limitado: só lança entradas/gastos e lê os totais do mês. */
@Entity
@Table(name = "fin_shortcut_keys")
public class ShortcutKey extends OwnedEntity {

	@Column(nullable = false, length = 60)
	private String name;

	@Column(name = "key_hash", nullable = false, length = 64, updatable = false)
	private String keyHash;

	@Column(name = "last_used_at")
	private Instant lastUsedAt;

	protected ShortcutKey() {
	}

	ShortcutKey(UUID userId, String name, String keyHash) {
		super(userId);
		this.name = name;
		this.keyHash = keyHash;
	}

	String getName() {
		return name;
	}

	Instant getLastUsedAt() {
		return lastUsedAt;
	}
}
