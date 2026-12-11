package br.com.chg.assistente.assistant;

import java.util.UUID;

import br.com.chg.assistente.assistant.AssistantDtos.MemoryCategory;
import br.com.chg.assistente.assistant.AssistantDtos.MemoryResponse;
import br.com.chg.assistente.assistant.AssistantDtos.MemorySource;
import br.com.chg.assistente.shared.domain.OwnedEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;

/** Fato que o usuário quer que o assistente lembre. Sempre visível e editável pelo usuário. */
@Entity
@Table(name = "ai_memories")
class Memory extends OwnedEntity {

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 12)
	private MemoryCategory category;

	@Column(nullable = false, length = 500)
	private String content;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 10)
	private MemorySource source;

	protected Memory() {
	}

	Memory(UUID userId, MemoryCategory category, String content, MemorySource source) {
		super(userId);
		this.source = source;
		apply(category, content);
	}

	void apply(MemoryCategory category, String content) {
		this.category = category;
		this.content = content.strip();
	}

	MemoryResponse toResponse() {
		return new MemoryResponse(getId(), category, content, source, getCreatedAt());
	}

	MemoryCategory getCategory() {
		return category;
	}

	String getContent() {
		return content;
	}
}
