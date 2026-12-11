package br.com.chg.assistente.telegram;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Optional;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import br.com.chg.assistente.assistant.AssistantService;
import br.com.chg.assistente.shared.web.ApiException;
import br.com.chg.assistente.telegram.TelegramDtos.PairingResponse;
import br.com.chg.assistente.telegram.TelegramDtos.SettingsRequest;
import br.com.chg.assistente.telegram.TelegramDtos.Status;

/** Vínculo da conta com o Telegram, do lado do Web App. */
@Service
public class TelegramService {

	/** Sem 0/O/1/I/L para facilitar a digitação manual. */
	private static final char[] ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789".toCharArray();
	private static final int CODE_LENGTH = 10;
	private static final SecureRandom RANDOM = new SecureRandom();

	private final TelegramLinkRepository links;
	private final PairingCodeRepository codes;
	private final TelegramClient client;
	private final TelegramProperties props;
	private final AssistantService assistant;
	private final Clock clock;

	TelegramService(TelegramLinkRepository links, PairingCodeRepository codes, TelegramClient client,
			TelegramProperties props, AssistantService assistant, Clock clock) {
		this.links = links;
		this.codes = codes;
		this.client = client;
		this.props = props;
		this.assistant = assistant;
		this.clock = clock;
	}

	@Transactional(readOnly = true)
	public Status status(UUID userId) {
		Optional<TelegramLink> link = links.findByUserId(userId);
		String bot = client.configured() ? client.botUsername().orElse(null) : null;
		boolean ai = assistant.status().configured();
		return link
			.map(l -> new Status(client.configured(), bot, true, l.getUsername(), l.getCreatedAt(), l.isNotifyDaily(),
					l.getDailyHour(), ai))
			.orElseGet(() -> new Status(client.configured(), bot, false, null, null, true, 7, ai));
	}

	/** Gera um código novo (invalida os anteriores). Só faz sentido com o bot configurado. */
	@Transactional
	public PairingResponse newPairingCode(UUID userId) {
		requireConfigured();
		if (links.findByUserId(userId).isPresent()) {
			throw ApiException.conflict("TELEGRAM_ALREADY_LINKED", "Esta conta já está vinculada. Desvincule antes.");
		}
		codes.deleteByUserId(userId);
		String code = randomCode();
		Instant expires = clock.instant().plus(props.pairingTtl());
		codes.save(new PairingCode(userId, sha256(code), expires));
		String deepLink = client.botUsername().map(u -> "https://t.me/" + u + "?start=" + code).orElse(null);
		return new PairingResponse(code, expires, deepLink);
	}

	@Transactional
	public Status updateSettings(UUID userId, SettingsRequest request) {
		TelegramLink link = requireLink(userId);
		link.settings(request.notifyDaily(), request.dailyHour());
		return status(userId);
	}

	@Transactional
	public void unlink(UUID userId) {
		TelegramLink link = requireLink(userId);
		links.delete(link);
		codes.deleteByUserId(userId);
	}

	/**
	 * Consome um código de pareamento enviado pelo chat. Retorna o id do usuário vinculado, ou vazio se o código
	 * for inválido/expirado ou se a conta/o chat já estiverem vinculados.
	 */
	@Transactional
	Optional<UUID> pair(String rawCode, long chatId, String username) {
		if (rawCode == null || rawCode.isBlank() || links.findByChatId(chatId).isPresent()) {
			return Optional.empty();
		}
		Optional<PairingCode> found = codes.findByCodeHash(sha256(rawCode.strip().toUpperCase()));
		if (found.isEmpty()) {
			return Optional.empty();
		}
		PairingCode code = found.get();
		codes.delete(code);
		if (code.getExpiresAt().isBefore(clock.instant()) || links.findByUserId(code.getUserId()).isPresent()) {
			return Optional.empty();
		}
		links.save(new TelegramLink(code.getUserId(), chatId, username));
		return Optional.of(code.getUserId());
	}

	@Transactional
	void setConversation(UUID linkId, UUID conversationId) {
		links.findById(linkId).ifPresent(l -> l.setConversationId(conversationId));
	}

	private TelegramLink requireLink(UUID userId) {
		return links.findByUserId(userId)
			.orElseThrow(() -> ApiException.notFound("TELEGRAM_NOT_LINKED", "Nenhum Telegram vinculado."));
	}

	private void requireConfigured() {
		if (!client.configured()) {
			throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "TELEGRAM_NOT_CONFIGURED",
					"A integração com o Telegram não está configurada no servidor (TELEGRAM_BOT_TOKEN).");
		}
	}

	static String randomCode() {
		char[] out = new char[CODE_LENGTH];
		for (int i = 0; i < out.length; i++) {
			out[i] = ALPHABET[RANDOM.nextInt(ALPHABET.length)];
		}
		return new String(out);
	}

	static String sha256(String value) {
		try {
			return HexFormat.of()
				.formatHex(MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8)));
		}
		catch (NoSuchAlgorithmException ex) {
			throw new IllegalStateException(ex);
		}
	}
}
