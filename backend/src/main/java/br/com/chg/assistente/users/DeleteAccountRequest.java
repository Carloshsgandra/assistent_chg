package br.com.chg.assistente.users;

import jakarta.validation.constraints.NotBlank;

public record DeleteAccountRequest(@NotBlank(message = "Confirme com sua senha.") String password) {
}
