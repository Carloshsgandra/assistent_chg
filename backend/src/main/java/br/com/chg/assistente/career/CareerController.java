package br.com.chg.assistente.career;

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

import br.com.chg.assistente.career.CareerDtos.EntryKind;
import br.com.chg.assistente.career.CareerDtos.EntryRequest;
import br.com.chg.assistente.career.CareerDtos.EntryResponse;
import br.com.chg.assistente.career.CareerDtos.Overview;
import br.com.chg.assistente.career.CareerDtos.SalaryRequest;
import br.com.chg.assistente.career.CareerDtos.SalaryResponse;
import br.com.chg.assistente.career.CareerDtos.SkillRequest;
import br.com.chg.assistente.career.CareerDtos.SkillResponse;
import br.com.chg.assistente.shared.security.CurrentUser;
import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/career")
public class CareerController {

	private final CareerService career;

	CareerController(CareerService career) {
		this.career = career;
	}

	@GetMapping("/overview")
	public Overview overview(@AuthenticationPrincipal Jwt jwt) {
		return career.overview(CurrentUser.id(jwt));
	}

	@GetMapping("/skills")
	public List<SkillResponse> skills(@AuthenticationPrincipal Jwt jwt) {
		return career.skills(CurrentUser.id(jwt));
	}

	@PostMapping("/skills")
	@ResponseStatus(HttpStatus.CREATED)
	public SkillResponse createSkill(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody SkillRequest request) {
		return career.createSkill(CurrentUser.id(jwt), request);
	}

	@PutMapping("/skills/{id}")
	public SkillResponse updateSkill(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
			@Valid @RequestBody SkillRequest request) {
		return career.updateSkill(CurrentUser.id(jwt), id, request);
	}

	@DeleteMapping("/skills/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void deleteSkill(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
		career.deleteSkill(CurrentUser.id(jwt), id);
	}

	@GetMapping("/entries")
	public List<EntryResponse> entries(@AuthenticationPrincipal Jwt jwt, @RequestParam(required = false) EntryKind kind) {
		return career.entries(CurrentUser.id(jwt), kind);
	}

	@PostMapping("/entries")
	@ResponseStatus(HttpStatus.CREATED)
	public EntryResponse createEntry(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody EntryRequest request) {
		return career.createEntry(CurrentUser.id(jwt), request);
	}

	@PutMapping("/entries/{id}")
	public EntryResponse updateEntry(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
			@Valid @RequestBody EntryRequest request) {
		return career.updateEntry(CurrentUser.id(jwt), id, request);
	}

	@DeleteMapping("/entries/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void deleteEntry(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
		career.deleteEntry(CurrentUser.id(jwt), id);
	}

	@GetMapping("/salaries")
	public List<SalaryResponse> salaries(@AuthenticationPrincipal Jwt jwt) {
		return career.salaries(CurrentUser.id(jwt));
	}

	@PostMapping("/salaries")
	@ResponseStatus(HttpStatus.CREATED)
	public SalaryResponse createSalary(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody SalaryRequest request) {
		return career.createSalary(CurrentUser.id(jwt), request);
	}

	@PutMapping("/salaries/{id}")
	public SalaryResponse updateSalary(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
			@Valid @RequestBody SalaryRequest request) {
		return career.updateSalary(CurrentUser.id(jwt), id, request);
	}

	@DeleteMapping("/salaries/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void deleteSalary(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
		career.deleteSalary(CurrentUser.id(jwt), id);
	}
}
