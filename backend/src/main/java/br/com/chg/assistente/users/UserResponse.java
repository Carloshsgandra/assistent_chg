package br.com.chg.assistente.users;

import java.time.Instant;
import java.util.UUID;

public record UserResponse(UUID id, String email, String name, String timezone, Instant createdAt) {

	public static UserResponse of(User user) {
		return new UserResponse(user.getId(), user.getEmail(), user.getName(), user.getTimezone(),
				user.getCreatedAt());
	}
}
