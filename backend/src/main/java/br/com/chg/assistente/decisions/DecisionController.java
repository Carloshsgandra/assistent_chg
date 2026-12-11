package br.com.chg.assistente.decisions;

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

import br.com.chg.assistente.decisions.DecisionDtos.DecisionRequest;
import br.com.chg.assistente.decisions.DecisionDtos.DecisionResponse;
import br.com.chg.assistente.decisions.DecisionDtos.Status;
import br.com.chg.assistente.shared.security.CurrentUser;
import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/decisions")
public class DecisionController {

	private final DecisionService decisions;

	DecisionController(DecisionService decisions) {
		this.decisions = decisions;
	}

	@GetMapping
	public List<DecisionResponse> list(@AuthenticationPrincipal Jwt jwt, @RequestParam(required = false) Status status) {
		return decisions.list(CurrentUser.id(jwt), status);
	}

	@PostMapping
	@ResponseStatus(HttpStatus.CREATED)
	public DecisionResponse create(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody DecisionRequest request) {
		return decisions.create(CurrentUser.id(jwt), request);
	}

	@PutMapping("/{id}")
	public DecisionResponse update(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
			@Valid @RequestBody DecisionRequest request) {
		return decisions.update(CurrentUser.id(jwt), id, request);
	}

	@DeleteMapping("/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void delete(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
		decisions.delete(CurrentUser.id(jwt), id);
	}
}
