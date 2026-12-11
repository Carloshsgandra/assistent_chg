package br.com.chg.assistente.shared.domain;

import java.time.Instant;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Id;
import jakarta.persistence.MappedSuperclass;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Version;

/**
 * Base das entidades que pertencem a um usuário: id gerado na aplicação, dono, datas técnicas e versão
 * para bloqueio otimista.
 */
@MappedSuperclass
public abstract class OwnedEntity {

	@Id
	private UUID id;

	@Column(name = "user_id", nullable = false, updatable = false)
	private UUID userId;

	@Column(name = "created_at", nullable = false, updatable = false)
	private Instant createdAt;

	@Column(name = "updated_at", nullable = false)
	private Instant updatedAt;

	// Wrapper: version == null indica entidade nova para o Spring Data (evita SELECT antes do INSERT).
	@Version
	private Long version;

	protected OwnedEntity() {
	}

	protected OwnedEntity(UUID userId) {
		this.id = UUID.randomUUID();
		this.userId = userId;
	}

	@PrePersist
	void onCreate() {
		Instant now = Instant.now();
		createdAt = now;
		updatedAt = now;
	}

	@PreUpdate
	void onUpdate() {
		updatedAt = Instant.now();
	}

	public UUID getId() {
		return id;
	}

	public UUID getUserId() {
		return userId;
	}

	public Instant getCreatedAt() {
		return createdAt;
	}

	public Instant getUpdatedAt() {
		return updatedAt;
	}
}
