package br.com.chg.assistente.users;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record UpdateProfileRequest(
		@NotBlank(message = "Informe seu nome.") @Size(max = 120, message = "Nome deve ter no máximo 120 caracteres.") String name,
		@NotBlank(message = "Informe o fuso horário.") @Size(max = 64, message = "Fuso horário inválido.") String timezone) {
}
