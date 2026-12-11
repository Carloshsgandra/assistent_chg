package br.com.chg.assistente.auth;

import java.time.Instant;
import java.util.UUID;

import br.com.chg.assistente.users.UserResponse;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** DTOs públicos do módulo de autenticação. */
public final class AuthDtos {

	private AuthDtos() {
	}

	public record RegisterRequest(
			@NotBlank(message = "Informe seu nome.") @Size(max = 120, message = "Nome deve ter no máximo 120 caracteres.") String name,
			@NotBlank(message = "Informe o e-mail.") @Email(message = "E-mail inválido.") @Size(max = 254, message = "E-mail longo demais.") String email,
			@NotBlank(message = "Informe a senha.") @Size(min = 10, max = 72, message = "A senha deve ter entre 10 e 72 caracteres.") String password,
			@Size(max = 64, message = "Fuso horário inválido.") String timezone) {
	}

	public record LoginRequest(
			@NotBlank(message = "Informe o e-mail.") @Size(max = 254, message = "E-mail longo demais.") String email,
			@NotBlank(message = "Informe a senha.") @Size(max = 200, message = "Senha longa demais.") String password) {
	}

	public record ChangePasswordRequest(
			@NotBlank(message = "Informe a senha atual.") @Size(max = 200, message = "Senha longa demais.") String currentPassword,
			@NotBlank(message = "Informe a nova senha.") @Size(min = 10, max = 72, message = "A senha deve ter entre 10 e 72 caracteres.") String newPassword) {
	}

	public record AuthResponse(String accessToken, String tokenType, long expiresIn, UserResponse user) {
	}

	public record AuthConfigResponse(boolean registrationEnabled) {
	}

	public record SessionResponse(UUID id, Instant createdAt, Instant expiresAt, String userAgent) {
	}

	/** Resultado interno: o refresh token bruto vai só para o cookie, nunca para o corpo da resposta. */
	public record AuthResult(AuthResponse response, String refreshToken) {
	}
}
