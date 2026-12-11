package br.com.chg.assistente.goals;

import java.util.List;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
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
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import br.com.chg.assistente.shared.security.CurrentUser;
import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/goals")
public class GoalController {

	private final GoalService service;

	public GoalController(GoalService service) {
		this.service = service;
	}

	@GetMapping
	public List<GoalResponse> list(@AuthenticationPrincipal Jwt jwt, @RequestParam(required = false) Integer year,
			@RequestParam(required = false) GoalStatus status) {
		return service.list(CurrentUser.id(jwt), year, status);
	}

	@GetMapping("/{id}")
	public GoalResponse get(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
		return service.get(CurrentUser.id(jwt), id);
	}

	@PostMapping
	@ResponseStatus(HttpStatus.CREATED)
	public GoalResponse create(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody GoalRequest request) {
		return service.create(CurrentUser.id(jwt), request);
	}

	@PutMapping("/{id}")
	public GoalResponse update(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
			@Valid @RequestBody GoalRequest request) {
		return service.update(CurrentUser.id(jwt), id, request);
	}

	@DeleteMapping("/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void delete(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
		service.delete(CurrentUser.id(jwt), id);
	}

	@PostMapping("/{id}/milestones")
	@ResponseStatus(HttpStatus.CREATED)
	public GoalResponse addMilestone(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
			@Valid @RequestBody MilestoneRequest request) {
		return service.addMilestone(CurrentUser.id(jwt), id, request);
	}

	@PutMapping("/{id}/milestones/{milestoneId}")
	public GoalResponse updateMilestone(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
			@PathVariable UUID milestoneId, @Valid @RequestBody MilestoneRequest request) {
		return service.updateMilestone(CurrentUser.id(jwt), id, milestoneId, request);
	}

	@DeleteMapping("/{id}/milestones/{milestoneId}")
	public GoalResponse deleteMilestone(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
			@PathVariable UUID milestoneId) {
		return service.deleteMilestone(CurrentUser.id(jwt), id, milestoneId);
	}

	@PutMapping(path = "/{id}/image", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
	public GoalResponse setImage(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
			@RequestPart("file") MultipartFile file) {
		return service.setImage(CurrentUser.id(jwt), id, file);
	}

	@DeleteMapping("/{id}/image")
	public GoalResponse removeImage(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
		return service.removeImage(CurrentUser.id(jwt), id);
	}
}
