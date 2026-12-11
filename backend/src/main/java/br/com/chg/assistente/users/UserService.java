package br.com.chg.assistente.users;

import java.util.UUID;

import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import br.com.chg.assistente.shared.web.ApiException;

@Service
public class UserService {

	private final UserRepository users;
	private final PasswordEncoder passwordEncoder;

	public UserService(UserRepository users, PasswordEncoder passwordEncoder) {
		this.users = users;
		this.passwordEncoder = passwordEncoder;
	}

	@Transactional(readOnly = true)
	public User get(UUID id) {
		// Conta excluída com access token ainda válido: tratar como não autenticado.
		return users.findById(id)
			.orElseThrow(() -> ApiException.unauthorized("ACCOUNT_NOT_FOUND", "Conta não encontrada. Entre novamente."));
	}

	@Transactional
	public User updateProfile(UUID id, UpdateProfileRequest request) {
		User user = get(id);
		user.updateProfile(request.name().trim(), Timezones.requireValid(request.timezone()));
		return user;
	}

	@Transactional
	public void deleteAccount(UUID id, String password) {
		User user = get(id);
		if (!passwordEncoder.matches(password, user.getPasswordHash())) {
			throw ApiException.forbidden("INVALID_PASSWORD", "Senha incorreta.");
		}
		// Dados dependentes são removidos por ON DELETE CASCADE no banco.
		users.delete(user);
	}
}
