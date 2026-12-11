package br.com.chg.assistente.assistant;

import java.util.Map;
import java.util.UUID;

import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import br.com.chg.assistente.shared.privacy.PersonalDataExporter;

@Component
@Order(26)
class AssistantDataExporter implements PersonalDataExporter {

	private final ConversationRepository conversations;
	private final ChatMessageRepository messages;
	private final MemoryService memories;
	private final AssistantActionRepository actions;

	AssistantDataExporter(ConversationRepository conversations, ChatMessageRepository messages,
			MemoryService memories, AssistantActionRepository actions) {
		this.conversations = conversations;
		this.messages = messages;
		this.memories = memories;
		this.actions = actions;
	}

	@Override
	public String section() {
		return "assistant";
	}

	@Override
	@Transactional(readOnly = true)
	public Object export(UUID userId) {
		return Map.of(
				"conversations", conversations.findByUserIdOrderByLastMessageAtDesc(userId).stream()
					.map(c -> Map.of("id", c.getId(), "title", c.getTitle(), "lastMessageAt", c.getLastMessageAt()))
					.toList(),
				"messages", messages.findByUserIdOrderByCreatedAtAsc(userId).stream()
					.map(m -> Map.of("conversationId", m.getConversationIdForExport(), "message", m.toResponse()))
					.toList(),
				"memories", memories.list(userId),
				"actions", actions.findByUserIdOrderByCreatedAtDesc(userId).stream().map(AssistantAction::toResponse).toList());
	}
}
