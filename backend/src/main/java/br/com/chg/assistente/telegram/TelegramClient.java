package br.com.chg.assistente.telegram;

import java.util.List;
import java.util.Optional;

/** Porta para a Bot API do Telegram (permite testar sem rede). */
public interface TelegramClient {

	boolean configured();

	/** @username do bot, obtido em getMe (vazio se indisponível). */
	Optional<String> botUsername();

	List<Update> getUpdates(long offset, int timeoutSeconds);

	void sendMessage(long chatId, String text, List<List<Button>> buttons);

	void answerCallback(String callbackId, String text);

	void typing(long chatId);

	record Update(long updateId, Message message, Callback callback) {
	}

	/** chatType: private, group, supergroup, channel. */
	record Message(long chatId, String chatType, String username, String text) {
	}

	record Callback(String id, long chatId, String data) {
	}

	record Button(String text, String callbackData) {
	}

	/** Falha de comunicação. A mensagem nunca contém o token. */
	class TelegramException extends RuntimeException {
		public TelegramException(String message) {
			super(message);
		}
	}
}
