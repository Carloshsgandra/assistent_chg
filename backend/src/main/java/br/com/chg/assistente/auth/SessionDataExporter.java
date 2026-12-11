package br.com.chg.assistente.auth;

import java.util.UUID;

import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

import br.com.chg.assistente.shared.privacy.PersonalDataExporter;

@Component
@Order(1)
class SessionDataExporter implements PersonalDataExporter {

	private final AuthService authService;

	SessionDataExporter(AuthService authService) {
		this.authService = authService;
	}

	@Override
	public String section() {
		return "activeSessions";
	}

	@Override
	public Object export(UUID userId) {
		return authService.activeSessions(userId);
	}
}
