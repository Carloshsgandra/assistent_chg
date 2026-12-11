package br.com.chg.assistente.images;

import java.time.Instant;
import java.util.UUID;

import jakarta.persistence.Basic;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/** Imagem enviada pelo usuário (ex.: Vision Board), guardada no próprio banco para backup único. */
@Entity
@Table(name = "images")
public class StoredImage {

	@Id
	private UUID id;

	@Column(name = "user_id", nullable = false, updatable = false)
	private UUID userId;

	@Column(name = "content_type", nullable = false, length = 32)
	private String contentType;

	@Column(name = "size_bytes", nullable = false)
	private int sizeBytes;

	@Basic(fetch = FetchType.LAZY)
	@Column(nullable = false)
	private byte[] data;

	@Column(name = "created_at", nullable = false, updatable = false)
	private Instant createdAt;

	protected StoredImage() {
	}

	StoredImage(UUID userId, String contentType, byte[] data, Instant now) {
		this.id = UUID.randomUUID();
		this.userId = userId;
		this.contentType = contentType;
		this.sizeBytes = data.length;
		this.data = data;
		this.createdAt = now;
	}

	public UUID getId() {
		return id;
	}

	public UUID getUserId() {
		return userId;
	}

	public String getContentType() {
		return contentType;
	}

	public int getSizeBytes() {
		return sizeBytes;
	}

	public byte[] getData() {
		return data;
	}
}
