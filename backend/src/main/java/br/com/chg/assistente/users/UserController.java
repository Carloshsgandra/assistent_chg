package br.com.chg.assistente.users;

import java.util.Map;

import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import br.com.chg.assistente.shared.privacy.DataExportService;
import br.com.chg.assistente.shared.security.CurrentUser;
import br.com.chg.assistente.shared.security.RefreshCookies;
import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/users/me")
public class UserController {

	private final UserService userService;
	private final DataExportService exportService;
	private final RefreshCookies refreshCookies;

	public UserController(UserService userService, DataExportService exportService, RefreshCookies refreshCookies) {
		this.userService = userService;
		this.exportService = exportService;
		this.refreshCookies = refreshCookies;
	}

	@GetMapping
	public UserResponse me(@AuthenticationPrincipal Jwt jwt) {
		return UserResponse.of(userService.get(CurrentUser.id(jwt)));
	}

	@PatchMapping
	public UserResponse update(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody UpdateProfileRequest request) {
		return UserResponse.of(userService.updateProfile(CurrentUser.id(jwt), request));
	}

	@GetMapping("/export")
	public ResponseEntity<Map<String, Object>> export(@AuthenticationPrincipal Jwt jwt) {
		return ResponseEntity.ok()
			.header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"assistente-cg-dados.json\"")
			.body(exportService.exportAll(CurrentUser.id(jwt)));
	}

	@DeleteMapping
	public ResponseEntity<Void> delete(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody DeleteAccountRequest request) {
		userService.deleteAccount(CurrentUser.id(jwt), request.password());
		return ResponseEntity.noContent().header(HttpHeaders.SET_COOKIE, refreshCookies.clear().toString()).build();
	}
}
