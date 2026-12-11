package br.com.chg.assistente.shared.config;

import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;
import java.util.List;

import org.junit.jupiter.api.Test;

class SecurityConfigTest {

	private SecurityConfig configWithSecret(String secret) {
		return new SecurityConfig(new SecurityProperties(
				new SecurityProperties.Jwt(secret, "assistente-cg", Duration.ofMinutes(15)), null, true, List.of(),
				null));
	}

	@Test
	void refusesToStartWithoutStrongSecret() {
		assertThatThrownBy(() -> configWithSecret(null).jwtSigningKey()).isInstanceOf(IllegalStateException.class)
			.hasMessageContaining("APP_JWT_SECRET");
		assertThatThrownBy(() -> configWithSecret("curto").jwtSigningKey()).isInstanceOf(IllegalStateException.class);
	}
}
