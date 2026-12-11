package br.com.chg.assistente.assistant;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import br.com.chg.assistente.assistant.AssistantDtos.ActionStatus;

interface ConversationRepository extends JpaRepository<Conversation, UUID> {

	List<Conversation> findByUserIdOrderByLastMessageAtDesc(UUID userId);

	Optional<Conversation> findByIdAndUserId(UUID id, UUID userId);
}

interface ChatMessageRepository extends JpaRepository<ChatMessage, UUID> {

	List<ChatMessage> findByConversationIdAndUserIdOrderByCreatedAtAsc(UUID conversationId, UUID userId);

	/** Mais recentes primeiro; o serviço reordena. */
	List<ChatMessage> findByConversationIdAndUserIdOrderByCreatedAtDesc(UUID conversationId, UUID userId,
			Pageable page);

	List<ChatMessage> findByUserIdOrderByCreatedAtAsc(UUID userId);
}

interface MemoryRepository extends JpaRepository<Memory, UUID> {

	List<Memory> findByUserIdOrderByCategoryAscCreatedAtAsc(UUID userId);

	Optional<Memory> findByIdAndUserId(UUID id, UUID userId);

	long countByUserId(UUID userId);
}

interface AssistantActionRepository extends JpaRepository<AssistantAction, UUID> {

	List<AssistantAction> findByUserIdAndStatusInOrderByCreatedAtDesc(UUID userId, Collection<ActionStatus> status);

	List<AssistantAction> findByUserIdOrderByCreatedAtDesc(UUID userId);

	List<AssistantAction> findByConversationIdAndUserIdOrderByCreatedAtAsc(UUID conversationId, UUID userId);

	Optional<AssistantAction> findByIdAndUserId(UUID id, UUID userId);
}
