package br.com.chg.assistente.assistant;

import java.util.List;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import br.com.chg.assistente.assistant.AssistantDtos.ActionResponse;
import br.com.chg.assistente.assistant.AssistantDtos.ActionStatus;
import br.com.chg.assistente.assistant.AssistantDtos.ChatRequest;
import br.com.chg.assistente.assistant.AssistantDtos.ChatResponse;
import br.com.chg.assistente.assistant.AssistantDtos.ConversationDetail;
import br.com.chg.assistente.assistant.AssistantDtos.ConversationSummary;
import br.com.chg.assistente.assistant.AssistantDtos.MemoryRequest;
import br.com.chg.assistente.assistant.AssistantDtos.MemoryResponse;
import br.com.chg.assistente.assistant.AssistantDtos.MemorySource;
import br.com.chg.assistente.assistant.AssistantDtos.Status;
import br.com.chg.assistente.shared.security.CurrentUser;
import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/assistant")
public class AssistantController {

	private final AssistantService assistant;
	private final MemoryService memories;
	private final ActionService actions;

	AssistantController(AssistantService assistant, MemoryService memories, ActionService actions) {
		this.assistant = assistant;
		this.memories = memories;
		this.actions = actions;
	}

	@GetMapping("/status")
	public Status status() {
		return assistant.status();
	}

	@PostMapping("/chat")
	public ChatResponse chat(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody ChatRequest request) {
		return assistant.chat(CurrentUser.id(jwt), request);
	}

	@GetMapping("/conversations")
	public List<ConversationSummary> conversations(@AuthenticationPrincipal Jwt jwt) {
		return assistant.conversations(CurrentUser.id(jwt));
	}

	@GetMapping("/conversations/{id}")
	public ConversationDetail conversation(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
		return assistant.conversation(CurrentUser.id(jwt), id);
	}

	@DeleteMapping("/conversations/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void deleteConversation(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
		assistant.deleteConversation(CurrentUser.id(jwt), id);
	}

	@GetMapping("/actions")
	public List<ActionResponse> actions(@AuthenticationPrincipal Jwt jwt,
			@RequestParam(required = false) ActionStatus status) {
		return actions.list(CurrentUser.id(jwt), status);
	}

	@PostMapping("/actions/{id}/confirm")
	public ActionResponse confirm(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
		return actions.confirm(CurrentUser.id(jwt), id);
	}

	@PostMapping("/actions/{id}/reject")
	public ActionResponse reject(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
		return actions.reject(CurrentUser.id(jwt), id);
	}

	@GetMapping("/memories")
	public List<MemoryResponse> memories(@AuthenticationPrincipal Jwt jwt) {
		return memories.list(CurrentUser.id(jwt));
	}

	@PostMapping("/memories")
	@ResponseStatus(HttpStatus.CREATED)
	public MemoryResponse createMemory(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody MemoryRequest request) {
		return memories.create(CurrentUser.id(jwt), request, MemorySource.USER);
	}

	@PutMapping("/memories/{id}")
	public MemoryResponse updateMemory(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
			@Valid @RequestBody MemoryRequest request) {
		return memories.update(CurrentUser.id(jwt), id, request);
	}

	@DeleteMapping("/memories/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void deleteMemory(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
		memories.delete(CurrentUser.id(jwt), id);
	}
}
