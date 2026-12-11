package br.com.chg.assistente.shared.config;

import java.time.Duration;
import java.util.List;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Configurações de segurança vindas de variáveis de ambiente (ver application.yml e .env.example).
 */
@ConfigurationProperties("app.security")
public record SecurityProperties(
		Jwt jwt,
		RefreshToken refreshToken,
		boolean registrationEnabled,
		List<String> corsAllowedOrigins,
		LoginRateLimit loginRateLimit) {

	public SecurityProperties {
		corsAllowedOrigins = corsAllowedOrigins == null ? List.of()
				: corsAllowedOrigins.stream().map(String::trim).filter(s -> !s.isEmpty()).toList();
	}

	public record Jwt(String secret, String issuer, Duration accessTokenTtl) {
	}

	public record RefreshToken(Duration ttl, String cookieName, boolean cookieSecure) {
	}

	public record LoginRateLimit(int maxFailures, Duration window) {
	}
}
