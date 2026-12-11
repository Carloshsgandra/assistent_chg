package br.com.chg.assistente.telegram;

import java.util.List;
import java.util.Optional;
import java.util.concurrent.CopyOnWriteArrayList;

/** Bot API falsa: registra o que seria enviado. getUpdates não entrega nada (os testes chamam o bot direto). */
class FakeTelegramClient implements TelegramClient {

	record Sent(long chatId, String text, List<List<Button>> buttons) {
	}

	final List<Sent> sent = new CopyOnWriteArrayList<>();
	final List<String> callbackAnswers = new CopyOnWriteArrayList<>();

	@Override
	public boolean configured() {
		return true;
	}

	@Override
	public Optional<String> botUsername() {
		return Optional.of("AssistenteCgTesteBot");
	}

	@Override
	public List<Update> getUpdates(long offset, int timeoutSeconds) {
		try {
			Thread.sleep(200);
		}
		catch (InterruptedException ex) {
			Thread.currentThread().interrupt();
		}
		return List.of();
	}

	@Override
	public void sendMessage(long chatId, String text, List<List<Button>> buttons) {
		sent.add(new Sent(chatId, text, buttons));
	}

	@Override
	public void answerCallback(String callbackId, String text) {
		callbackAnswers.add(text);
	}

	@Override
	public void typing(long chatId) {
	}

	Sent last(long chatId) {
		for (int i = sent.size() - 1; i >= 0; i--) {
			if (sent.get(i).chatId() == chatId) {
				return sent.get(i);
			}
		}
		throw new AssertionError("Nada enviado para o chat " + chatId);
	}

	List<Sent> to(long chatId) {
		return sent.stream().filter(s -> s.chatId() == chatId).toList();
	}
}
