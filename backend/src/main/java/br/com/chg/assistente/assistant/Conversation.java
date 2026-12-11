package br.com.chg.assistente.assistant;

import java.time.Instant;
import java.util.UUID;

import br.com.chg.assistente.shared.domain.OwnedEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;

@Entity
@Table(name = "ai_conversations")
class Conversation extends OwnedEntity {

	@Column(nullable = false, length = 120)
	private String title;

	@Column(name = "last_message_at", nullable = false)
	private Instant lastMessageAt;

	protected Conversation() {
	}

	Conversation(UUID userId, String firstMessage) {
		super(userId);
		String t = firstMessage.strip().replaceAll("\\s+", " ");
		title = t.length() > 80 ? t.substring(0, 77) + "..." : t;
		lastMessageAt = Instant.now();
	}

	void touch() {
		lastMessageAt = Instant.now();
	}

	String getTitle() {
		return title;
	}

	Instant getLastMessageAt() {
		return lastMessageAt;
	}
}
