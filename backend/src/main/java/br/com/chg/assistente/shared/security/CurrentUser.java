package br.com.chg.assistente.shared.security;

import java.util.UUID;

import org.springframework.security.oauth2.jwt.Jwt;

/** Extrai o id do usuário autenticado do JWT (claim "sub"). */
public final class CurrentUser {

	private CurrentUser() {
	}

	public static UUID id(Jwt jwt) {
		return UUID.fromString(jwt.getSubject());
	}
}
