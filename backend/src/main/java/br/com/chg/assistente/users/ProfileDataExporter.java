package br.com.chg.assistente.users;

import java.util.UUID;

import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

import br.com.chg.assistente.shared.privacy.PersonalDataExporter;

@Component
@Order(0)
class ProfileDataExporter implements PersonalDataExporter {

	private final UserService userService;

	ProfileDataExporter(UserService userService) {
		this.userService = userService;
	}

	@Override
	public String section() {
		return "profile";
	}

	@Override
	public Object export(UUID userId) {
		return UserResponse.of(userService.get(userId));
	}
}
