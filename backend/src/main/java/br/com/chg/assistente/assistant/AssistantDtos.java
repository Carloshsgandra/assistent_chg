package br.com.chg.assistente.assistant;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public final class AssistantDtos {

	private AssistantDtos() {
	}

	public enum MessageRole {
		USER, ASSISTANT
	}

	public enum MemoryCategory {
		PREFERENCE, FACT, ROUTINE, CONTEXT, OTHER
	}

	public enum MemorySource {
		USER, ASSISTANT
	}

	public enum ActionKind {
		CREATE_TASK, PLAN_TASK, SAVE_MEMORY
	}

	public enum ActionStatus {
		PENDING, CONFIRMED, REJECTED, FAILED
	}

	/** configured=false: falta ANTHROPIC_API_KEY no servidor. */
	public record Status(boolean configured, String model, String provider, int maxMessagesPerHour) {
	}

	public record ChatRequest(UUID conversationId,
			@NotBlank(message = "Escreva uma mensagem.") @Size(max = 4000, message = "Máximo de 4000 caracteres.") String message) {
	}

	public record MessageResponse(UUID id, MessageRole role, String content, List<String> toolsUsed,
			Instant createdAt) {
	}

	/** truncated: a resposta foi cortada pelo limite de tamanho; refused: o modelo recusou responder. */
	public record ChatResponse(UUID conversationId, MessageResponse reply, List<ActionResponse> actions,
			boolean truncated, boolean refused) {
	}

	public record ConversationSummary(UUID id, String title, Instant lastMessageAt) {
	}

	public record ConversationDetail(UUID id, String title, List<MessageResponse> messages,
			List<ActionResponse> actions) {
	}

	public record MemoryRequest(@NotNull(message = "Escolha a categoria.") MemoryCategory category,
			@NotBlank(message = "Escreva o que deve ser lembrado.") @Size(max = 500, message = "Máximo de 500 caracteres.") String content) {
	}

	public record MemoryResponse(UUID id, MemoryCategory category, String content, MemorySource source,
			Instant createdAt) {
	}

	public record ActionResponse(UUID id, UUID conversationId, ActionKind kind, String summary, ActionStatus status,
			String result, Instant createdAt, Instant resolvedAt) {
	}
}
