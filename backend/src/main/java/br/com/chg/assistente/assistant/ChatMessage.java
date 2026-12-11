package br.com.chg.assistente.assistant;

import java.util.Arrays;
import java.util.List;
import java.util.UUID;

import br.com.chg.assistente.assistant.AssistantDtos.MessageResponse;
import br.com.chg.assistente.assistant.AssistantDtos.MessageRole;
import br.com.chg.assistente.shared.domain.OwnedEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;

@Entity
@Table(name = "ai_messages")
class ChatMessage extends OwnedEntity {

	@Column(name = "conversation_id", nullable = false, updatable = false)
	private UUID conversationId;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 10)
	private MessageRole role;

	@Column(nullable = false)
	private String content;

	@Column(name = "tools_used", length = 500)
	private String toolsUsed;

	protected ChatMessage() {
	}

	ChatMessage(UUID userId, UUID conversationId, MessageRole role, String content, List<String> tools) {
		super(userId);
		this.conversationId = conversationId;
		this.role = role;
		this.content = content;
		String joined = tools == null || tools.isEmpty() ? null : String.join(",", tools);
		this.toolsUsed = joined != null && joined.length() > 500 ? joined.substring(0, 500) : joined;
	}

	MessageResponse toResponse() {
		List<String> tools = toolsUsed == null ? List.of() : Arrays.asList(toolsUsed.split(","));
		return new MessageResponse(getId(), role, content, tools, getCreatedAt());
	}

	UUID getConversationIdForExport() {
		return conversationId;
	}

	MessageRole getRole() {
		return role;
	}

	String getContent() {
		return content;
	}
}
