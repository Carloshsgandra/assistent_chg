package br.com.chg.assistente.assistant;

import java.time.Instant;
import java.util.UUID;

import br.com.chg.assistente.assistant.AssistantDtos.ActionKind;
import br.com.chg.assistente.assistant.AssistantDtos.ActionResponse;
import br.com.chg.assistente.assistant.AssistantDtos.ActionStatus;
import br.com.chg.assistente.shared.domain.OwnedEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;

/** Ação proposta pelo assistente. Só é executada quando o usuário confirma. */
@Entity
@Table(name = "ai_actions")
class AssistantAction extends OwnedEntity {

	@Column(name = "conversation_id")
	private UUID conversationId;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 12)
	private ActionKind kind;

	@Column(nullable = false, length = 300)
	private String summary;

	@Column(nullable = false)
	private String payload;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 10)
	private ActionStatus status;

	@Column(length = 300)
	private String result;

	@Column(name = "resolved_at")
	private Instant resolvedAt;

	protected AssistantAction() {
	}

	AssistantAction(UUID userId, UUID conversationId, ActionKind kind, String summary, String payload) {
		super(userId);
		this.conversationId = conversationId;
		this.kind = kind;
		this.summary = summary.length() > 300 ? summary.substring(0, 297) + "..." : summary;
		this.payload = payload;
		this.status = ActionStatus.PENDING;
	}

	void resolve(ActionStatus newStatus, String resultText) {
		status = newStatus;
		result = resultText == null ? null : resultText.length() > 300 ? resultText.substring(0, 297) + "..." : resultText;
		resolvedAt = Instant.now();
	}

	ActionResponse toResponse() {
		return new ActionResponse(getId(), conversationId, kind, summary, status, result, getCreatedAt(), resolvedAt);
	}

	ActionKind getKind() {
		return kind;
	}

	ActionStatus getStatus() {
		return status;
	}

	String getPayload() {
		return payload;
	}

	UUID getConversationId() {
		return conversationId;
	}
}
