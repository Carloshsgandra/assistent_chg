package br.com.chg.assistente.auth;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import br.com.chg.assistente.auth.AuthDtos.AuthResponse;
import br.com.chg.assistente.auth.AuthDtos.AuthResult;
import br.com.chg.assistente.auth.AuthDtos.ChangePasswordRequest;
import br.com.chg.assistente.auth.AuthDtos.LoginRequest;
import br.com.chg.assistente.auth.AuthDtos.RegisterRequest;
import br.com.chg.assistente.auth.AuthDtos.SessionResponse;
import br.com.chg.assistente.shared.config.SecurityProperties;
import br.com.chg.assistente.shared.web.ApiException;
import br.com.chg.assistente.users.Timezones;
import br.com.chg.assistente.users.User;
import br.com.chg.assistente.users.UserRepository;
import br.com.chg.assistente.users.UserResponse;
import br.com.chg.assistente.users.UserService;

@Service
public class AuthService {

	private static final Logger log = LoggerFactory.getLogger(AuthService.class);
	private static final int BCRYPT_MAX_BYTES = 72;
	private static final int USER_AGENT_MAX = 255;

	private final UserRepository users;
	private final UserService userService;
	private final RefreshTokenRepository refreshTokens;
	private final PasswordEncoder passwordEncoder;
	private final JwtTokenService jwtTokenService;
	private final LoginAttemptLimiter limiter;
	private final Clock clock;
	private final boolean registrationEnabled;
	private final Duration refreshTtl;
	/** Hash fixo usado quando o e-mail não existe, para o tempo de resposta não revelar contas cadastradas. */
	private final String dummyHash;

	public AuthService(UserRepository users, UserService userService, RefreshTokenRepository refreshTokens,
			PasswordEncoder passwordEncoder, JwtTokenService jwtTokenService, LoginAttemptLimiter limiter, Clock clock,
			SecurityProperties properties) {
		this.users = users;
		this.userService = userService;
		this.refreshTokens = refreshTokens;
		this.passwordEncoder = passwordEncoder;
		this.jwtTokenService = jwtTokenService;
		this.limiter = limiter;
		this.clock = clock;
		this.registrationEnabled = properties.registrationEnabled();
		this.refreshTtl = properties.refreshToken().ttl();
		this.dummyHash = passwordEncoder.encode(UUID.randomUUID().toString());
	}

	public boolean isRegistrationEnabled() {
		return registrationEnabled;
	}

	@Transactional
	public AuthResult register(RegisterRequest request, String userAgent) {
		if (!registrationEnabled) {
			throw ApiException.forbidden("REGISTRATION_DISABLED", "O cadastro de novas contas está desativado.");
		}
		String email = normalizeEmail(request.email());
		requirePasswordWithinLimit(request.password());
		String timezone = request.timezone() == null || request.timezone().isBlank() ? Timezones.DEFAULT
				: Timezones.requireValid(request.timezone());
		if (users.existsByEmail(email)) {
			throw ApiException.conflict("EMAIL_IN_USE", "Já existe uma conta com este e-mail.");
		}
		User user = new User(email, passwordEncoder.encode(request.password()), request.name().trim(), timezone,
				Instant.now(clock));
		try {
			users.saveAndFlush(user);
		}
		catch (DataIntegrityViolationException ex) {
			// Corrida entre dois cadastros simultâneos com o mesmo e-mail.
			throw ApiException.conflict("EMAIL_IN_USE", "Já existe uma conta com este e-mail.");
		}
		log.info("Conta criada: userId={}", user.getId());
		return startSession(user, UUID.randomUUID(), userAgent);
	}

	@Transactional
	public AuthResult login(LoginRequest request, String clientIp, String userAgent) {
		String email = normalizeEmail(request.email());
		String emailKey = "email:" + email;
		String ipKey = "ip:" + clientIp;
		if (limiter.isBlocked(emailKey) || limiter.isBlocked(ipKey)) {
			throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "TOO_MANY_ATTEMPTS",
					"Muitas tentativas falhas. Aguarde alguns minutos e tente novamente.");
		}
		User user = users.findByEmail(email).orElse(null);
		String hash = user != null ? user.getPasswordHash() : dummyHash;
		boolean matches = passwordEncoder.matches(request.password(), hash);
		if (user == null || !matches) {
			limiter.recordFailure(emailKey);
			limiter.recordFailure(ipKey);
			log.info("Login recusado");
			throw ApiException.unauthorized("INVALID_CREDENTIALS", "E-mail ou senha incorretos.");
		}
		limiter.reset(emailKey);
		return startSession(user, UUID.randomUUID(), userAgent);
	}

	@Transactional(noRollbackFor = ApiException.class)
	public AuthResult refresh(String rawToken, String userAgent) {
		if (rawToken == null || rawToken.isBlank()) {
			throw ApiException.unauthorized("NO_SESSION", "Sessão ausente. Entre novamente.");
		}
		Instant now = Instant.now(clock);
		RefreshToken current = refreshTokens.findByTokenHashForUpdate(TokenHasher.sha256(rawToken))
			.orElseThrow(() -> ApiException.unauthorized("INVALID_SESSION", "Sessão inválida. Entre novamente."));
		if (current.isRevoked()) {
			// Token já trocado sendo reapresentado: possível roubo. Encerra a sessão inteira.
			int revoked = refreshTokens.revokeFamily(current.getFamilyId(), now);
			log.warn("Reuso de refresh token detectado: userId={}, tokensRevogados={}", current.getUserId(), revoked);
			throw ApiException.unauthorized("SESSION_REVOKED", "Sessão encerrada por segurança. Entre novamente.");
		}
		if (current.isExpired(now)) {
			throw ApiException.unauthorized("SESSION_EXPIRED", "Sessão expirada. Entre novamente.");
		}
		current.revoke(now);
		User user = userService.get(current.getUserId());
		return startSession(user, current.getFamilyId(), userAgent);
	}

	@Transactional
	public void logout(String rawToken) {
		if (rawToken == null || rawToken.isBlank()) {
			return;
		}
		refreshTokens.findByTokenHash(TokenHasher.sha256(rawToken))
			.ifPresent(token -> refreshTokens.revokeFamily(token.getFamilyId(), Instant.now(clock)));
	}

	@Transactional
	public void logoutEverywhere(UUID userId) {
		refreshTokens.revokeAllForUser(userId, Instant.now(clock));
	}

	@Transactional
	public AuthResult changePassword(UUID userId, ChangePasswordRequest request, String userAgent) {
		User user = userService.get(userId);
		if (!passwordEncoder.matches(request.currentPassword(), user.getPasswordHash())) {
			throw ApiException.forbidden("INVALID_PASSWORD", "Senha atual incorreta.");
		}
		requirePasswordWithinLimit(request.newPassword());
		if (passwordEncoder.matches(request.newPassword(), user.getPasswordHash())) {
			throw ApiException.badRequest("SAME_PASSWORD", "A nova senha deve ser diferente da atual.");
		}
		user.changePasswordHash(passwordEncoder.encode(request.newPassword()));
		// Encerra todas as outras sessões e abre uma nova para este dispositivo.
		refreshTokens.revokeAllForUser(userId, Instant.now(clock));
		return startSession(user, UUID.randomUUID(), userAgent);
	}

	@Transactional(readOnly = true)
	public List<SessionResponse> activeSessions(UUID userId) {
		return refreshTokens.findActive(userId, Instant.now(clock))
			.stream()
			.map(t -> new SessionResponse(t.getFamilyId(), t.getCreatedAt(), t.getExpiresAt(), t.getUserAgent()))
			.toList();
	}

	private AuthResult startSession(User user, UUID familyId, String userAgent) {
		Instant now = Instant.now(clock);
		String raw = TokenHasher.newToken();
		refreshTokens.save(new RefreshToken(user.getId(), TokenHasher.sha256(raw), familyId, now, now.plus(refreshTtl),
				truncate(userAgent)));
		AuthResponse response = new AuthResponse(jwtTokenService.issue(user), "Bearer", jwtTokenService.ttlSeconds(),
				UserResponse.of(user));
		return new AuthResult(response, raw);
	}

	private static void requirePasswordWithinLimit(String password) {
		if (password.getBytes(StandardCharsets.UTF_8).length > BCRYPT_MAX_BYTES) {
			throw ApiException.badRequest("PASSWORD_TOO_LONG", "Senha longa demais (máximo de 72 bytes).");
		}
	}

	private static String normalizeEmail(String email) {
		return email.trim().toLowerCase(Locale.ROOT);
	}

	private static String truncate(String userAgent) {
		if (userAgent == null) {
			return null;
		}
		return userAgent.length() <= USER_AGENT_MAX ? userAgent : userAgent.substring(0, USER_AGENT_MAX);
	}
}
