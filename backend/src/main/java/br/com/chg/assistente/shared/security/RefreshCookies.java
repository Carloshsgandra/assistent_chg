package br.com.chg.assistente.shared.security;

import java.time.Duration;

import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Component;

import br.com.chg.assistente.shared.config.SecurityProperties;

/**
 * Cria o cookie do refresh token: HttpOnly (inacessível ao JavaScript), SameSite=Strict e restrito a /api/auth.
 */
@Component
public class RefreshCookies {

	public static final String PATH = "/api/auth";

	private final SecurityProperties.RefreshToken config;

	public RefreshCookies(SecurityProperties properties) {
		this.config = properties.refreshToken();
	}

	public String name() {
		return config.cookieName();
	}

	public ResponseCookie create(String rawToken) {
		return base(rawToken).maxAge(config.ttl()).build();
	}

	public ResponseCookie clear() {
		return base("").maxAge(Duration.ZERO).build();
	}

	private ResponseCookie.ResponseCookieBuilder base(String value) {
		return ResponseCookie.from(config.cookieName(), value)
			.httpOnly(true)
			.secure(config.cookieSecure())
			.sameSite("Strict")
			.path(PATH);
	}
}
