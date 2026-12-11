package br.com.chg.assistente.assistant;

import java.util.List;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import br.com.chg.assistente.assistant.AssistantDtos.MemoryRequest;
import br.com.chg.assistente.assistant.AssistantDtos.MemoryResponse;
import br.com.chg.assistente.assistant.AssistantDtos.MemorySource;
import br.com.chg.assistente.shared.web.ApiException;

/** Memória estruturada do assistente: fatos curtos, categorizados, sempre sob controle do usuário. */
@Service
public class MemoryService {

	static final int MAX_MEMORIES = 100;

	private final MemoryRepository memories;

	MemoryService(MemoryRepository memories) {
		this.memories = memories;
	}

	@Transactional(readOnly = true)
	public List<MemoryResponse> list(UUID userId) {
		return memories.findByUserIdOrderByCategoryAscCreatedAtAsc(userId).stream().map(Memory::toResponse).toList();
	}

	@Transactional
	public MemoryResponse create(UUID userId, MemoryRequest request, MemorySource source) {
		if (memories.countByUserId(userId) >= MAX_MEMORIES) {
			throw ApiException.conflict("MEMORY_FULL",
					"Limite de " + MAX_MEMORIES + " memórias atingido. Apague as que não servem mais.");
		}
		return memories.save(new Memory(userId, request.category(), request.content(), source)).toResponse();
	}

	@Transactional
	public MemoryResponse update(UUID userId, UUID id, MemoryRequest request) {
		Memory m = require(userId, id);
		m.apply(request.category(), request.content());
		return m.toResponse();
	}

	@Transactional
	public void delete(UUID userId, UUID id) {
		memories.delete(require(userId, id));
	}

	private Memory require(UUID userId, UUID id) {
		return memories.findByIdAndUserId(id, userId)
			.orElseThrow(() -> ApiException.notFound("MEMORY_NOT_FOUND", "Memória não encontrada."));
	}
}
