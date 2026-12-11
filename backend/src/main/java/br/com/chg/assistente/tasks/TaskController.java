package br.com.chg.assistente.tasks;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import org.springframework.format.annotation.DateTimeFormat;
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

import br.com.chg.assistente.shared.security.CurrentUser;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

@RestController
@RequestMapping("/api/tasks")
public class TaskController {

	private final TaskService service;

	public TaskController(TaskService service) {
		this.service = service;
	}

	@GetMapping
	public List<TaskResponse> list(@AuthenticationPrincipal Jwt jwt,
			@RequestParam(defaultValue = "OPEN") TaskView view, @RequestParam(required = false) UUID goalId) {
		return service.list(CurrentUser.id(jwt), view, goalId);
	}

	@GetMapping("/{id}")
	public TaskResponse get(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
		return service.get(CurrentUser.id(jwt), id);
	}

	@PostMapping
	@ResponseStatus(HttpStatus.CREATED)
	public TaskResponse create(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody TaskRequest request) {
		return service.create(CurrentUser.id(jwt), request);
	}

	@PutMapping("/{id}")
	public TaskResponse update(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
			@Valid @RequestBody TaskRequest request) {
		return service.update(CurrentUser.id(jwt), id, request);
	}

	@DeleteMapping("/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void delete(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
		service.delete(CurrentUser.id(jwt), id);
	}

	@PostMapping("/{id}/complete")
	public TaskService.CompletionResult complete(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
		return service.complete(CurrentUser.id(jwt), id);
	}

	@PostMapping("/{id}/reopen")
	public TaskResponse reopen(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
		return service.reopen(CurrentUser.id(jwt), id);
	}

	@GetMapping("/priorities")
	public List<TaskResponse> priorities(@AuthenticationPrincipal Jwt jwt,
			@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date) {
		return service.priorities(CurrentUser.id(jwt), date);
	}

	public record PrioritiesRequest(@NotNull(message = "Informe as tarefas.") @Size(max = 10) List<@NotNull UUID> taskIds) {
	}

	@PutMapping("/priorities")
	public List<TaskResponse> setPriorities(@AuthenticationPrincipal Jwt jwt,
			@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
			@Valid @RequestBody PrioritiesRequest request) {
		return service.setPriorities(CurrentUser.id(jwt), date, request.taskIds());
	}
}
