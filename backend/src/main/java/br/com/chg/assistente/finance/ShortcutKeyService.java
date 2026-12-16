package br.com.chg.assistente.finance;

import java.time.Clock;
import java.util.List;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import br.com.chg.assistente.auth.TokenHasher;
import br.com.chg.assistente.finance.QuickDtos.NewShortcutKey;
import br.com.chg.assistente.finance.QuickDtos.ShortcutKeyResponse;
import br.com.chg.assistente.shared.web.ApiException;

@Service
public class ShortcutKeyService {

	static final int MAX_KEYS = 5;

	private final ShortcutKeyRepository keys;
	private final Clock clock;

	ShortcutKeyService(ShortcutKeyRepository keys, Clock clock) {
		this.keys = keys;
		this.clock = clock;
	}

	@Transactional(readOnly = true)
	public List<ShortcutKeyResponse> list(UUID userId) {
		return keys.findByUserIdOrderByCreatedAtAsc(userId).stream().map(ShortcutKeyResponse::of).toList();
	}

	@Transactional
	public NewShortcutKey create(UUID userId, String name) {
		if (keys.countByUserId(userId) >= MAX_KEYS) {
			throw ApiException.conflict("TOO_MANY_KEYS", "Limite de " + MAX_KEYS + " chaves. Revogue uma antes.");
		}
		String key = "cg_" + TokenHasher.newToken();
		ShortcutKey saved = keys.save(new ShortcutKey(userId, name.trim(), TokenHasher.sha256(key)));
		return new NewShortcutKey(saved.getId(), saved.getName(), key);
	}

	@Transactional
	public void revoke(UUID userId, UUID id) {
		keys.delete(keys.findByIdAndUserId(id, userId)
			.orElseThrow(() -> ApiException.notFound("KEY_NOT_FOUND", "Chave não encontrada.")));
	}

	/** Dono da chave, ou 401. */
	@Transactional
	public UUID authenticate(String key) {
		if (key == null || key.isBlank() || key.length() > 100) {
			throw invalid();
		}
		ShortcutKey found = keys.findByKeyHash(TokenHasher.sha256(key.trim())).orElseThrow(ShortcutKeyService::invalid);
		keys.markUsed(found.getId(), clock.instant());
		return found.getUserId();
	}

	private static ApiException invalid() {
		return ApiException.unauthorized("INVALID_KEY", "Chave inválida ou revogada.");
	}
}
