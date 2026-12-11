package br.com.chg.assistente.health;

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

import br.com.chg.assistente.health.HealthDtos.Overview;
import br.com.chg.assistente.health.HealthDtos.Settings;
import br.com.chg.assistente.health.HealthDtos.SettingsRequest;
import br.com.chg.assistente.health.HealthDtos.SleepRequest;
import br.com.chg.assistente.health.HealthDtos.SleepResponse;
import br.com.chg.assistente.health.HealthDtos.WorkoutRequest;
import br.com.chg.assistente.health.HealthDtos.WorkoutResponse;
import br.com.chg.assistente.shared.security.CurrentUser;
import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/health")
public class HealthController {

	private final HealthService health;

	HealthController(HealthService health) {
		this.health = health;
	}

	@GetMapping("/overview")
	public Overview overview(@AuthenticationPrincipal Jwt jwt) {
		return health.overview(CurrentUser.id(jwt));
	}

	@PutMapping("/settings")
	public Settings saveSettings(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody SettingsRequest request) {
		return health.saveSettings(CurrentUser.id(jwt), request);
	}

	@GetMapping("/workouts")
	public List<WorkoutResponse> workouts(@AuthenticationPrincipal Jwt jwt,
			@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
			@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
		return health.workouts(CurrentUser.id(jwt), from, to);
	}

	@PostMapping("/workouts")
	@ResponseStatus(HttpStatus.CREATED)
	public WorkoutResponse createWorkout(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody WorkoutRequest request) {
		return health.createWorkout(CurrentUser.id(jwt), request);
	}

	@PutMapping("/workouts/{id}")
	public WorkoutResponse updateWorkout(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
			@Valid @RequestBody WorkoutRequest request) {
		return health.updateWorkout(CurrentUser.id(jwt), id, request);
	}

	@DeleteMapping("/workouts/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void deleteWorkout(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
		health.deleteWorkout(CurrentUser.id(jwt), id);
	}

	@GetMapping("/sleep")
	public List<SleepResponse> sleep(@AuthenticationPrincipal Jwt jwt,
			@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
			@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
		return health.sleep(CurrentUser.id(jwt), from, to);
	}

	@PutMapping("/sleep")
	public SleepResponse saveSleep(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody SleepRequest request) {
		return health.saveSleep(CurrentUser.id(jwt), request);
	}

	@DeleteMapping("/sleep/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void deleteSleep(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
		health.deleteSleep(CurrentUser.id(jwt), id);
	}
}
