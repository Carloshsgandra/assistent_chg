package br.com.chg.assistente.auth;

import java.util.List;

import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import br.com.chg.assistente.auth.AuthDtos.AuthConfigResponse;
import br.com.chg.assistente.auth.AuthDtos.AuthResponse;
import br.com.chg.assistente.auth.AuthDtos.AuthResult;
import br.com.chg.assistente.auth.AuthDtos.ChangePasswordRequest;
import br.com.chg.assistente.auth.AuthDtos.LoginRequest;
import br.com.chg.assistente.auth.AuthDtos.RegisterRequest;
import br.com.chg.assistente.auth.AuthDtos.SessionResponse;
import br.com.chg.assistente.shared.security.CurrentUser;
import br.com.chg.assistente.shared.security.RefreshCookies;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

	private final AuthService authService;
	private final RefreshCookies cookies;

	public AuthController(AuthService authService, RefreshCookies cookies) {
		this.authService = authService;
		this.cookies = cookies;
	}

	@GetMapping("/config")
	public AuthConfigResponse config() {
		return new AuthConfigResponse(authService.isRegistrationEnabled());
	}

	@PostMapping("/register")
	public ResponseEntity<AuthResponse> register(@Valid @RequestBody RegisterRequest request,
			@RequestHeader(value = HttpHeaders.USER_AGENT, required = false) String userAgent) {
		return withCookie(HttpStatus.CREATED, authService.register(request, userAgent));
	}

	@PostMapping("/login")
	public ResponseEntity<AuthResponse> login(@Valid @RequestBody LoginRequest request, HttpServletRequest http,
			@RequestHeader(value = HttpHeaders.USER_AGENT, required = false) String userAgent) {
		return withCookie(HttpStatus.OK, authService.login(request, http.getRemoteAddr(), userAgent));
	}

	@PostMapping("/refresh")
	public ResponseEntity<AuthResponse> refresh(HttpServletRequest http,
			@RequestHeader(value = HttpHeaders.USER_AGENT, required = false) String userAgent) {
		return withCookie(HttpStatus.OK, authService.refresh(readCookie(http), userAgent));
	}

	@PostMapping("/logout")
	public ResponseEntity<Void> logout(HttpServletRequest http) {
		authService.logout(readCookie(http));
		return ResponseEntity.noContent().header(HttpHeaders.SET_COOKIE, cookies.clear().toString()).build();
	}

	@PostMapping("/logout-all")
	public ResponseEntity<Void> logoutAll(@AuthenticationPrincipal Jwt jwt) {
		authService.logoutEverywhere(CurrentUser.id(jwt));
		return ResponseEntity.noContent().header(HttpHeaders.SET_COOKIE, cookies.clear().toString()).build();
	}

	@PostMapping("/password")
	public ResponseEntity<AuthResponse> changePassword(@AuthenticationPrincipal Jwt jwt,
			@Valid @RequestBody ChangePasswordRequest request,
			@RequestHeader(value = HttpHeaders.USER_AGENT, required = false) String userAgent) {
		return withCookie(HttpStatus.OK, authService.changePassword(CurrentUser.id(jwt), request, userAgent));
	}

	@GetMapping("/sessions")
	public List<SessionResponse> sessions(@AuthenticationPrincipal Jwt jwt) {
		return authService.activeSessions(CurrentUser.id(jwt));
	}

	private String readCookie(HttpServletRequest http) {
		if (http.getCookies() == null) {
			return null;
		}
		for (var cookie : http.getCookies()) {
			if (cookies.name().equals(cookie.getName())) {
				return cookie.getValue();
			}
		}
		return null;
	}

	private ResponseEntity<AuthResponse> withCookie(HttpStatus status, AuthResult result) {
		return ResponseEntity.status(status)
			.header(HttpHeaders.SET_COOKIE, cookies.create(result.refreshToken()).toString())
			.header(HttpHeaders.CACHE_CONTROL, "no-store")
			.body(result.response());
	}
}
