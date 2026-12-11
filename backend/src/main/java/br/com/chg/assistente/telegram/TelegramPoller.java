package br.com.chg.assistente.telegram;

import java.util.List;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.SmartLifecycle;
import org.springframework.stereotype.Component;

import br.com.chg.assistente.telegram.TelegramClient.TelegramException;
import br.com.chg.assistente.telegram.TelegramClient.Update;

/**
 * Busca atualizações por long polling (getUpdates) numa thread própria. Só inicia com o token configurado. Não
 * exige URL pública nem webhook. As atualizações são tratadas em ordem, uma por vez.
 */
@Component
class TelegramPoller implements SmartLifecycle {

	private static final Logger log = LoggerFactory.getLogger(TelegramPoller.class);

	private final TelegramClient client;
	private final TelegramBot bot;
	private final TelegramProperties props;
	private volatile boolean running;
	private Thread thread;
	private long offset;

	TelegramPoller(TelegramClient client, TelegramBot bot, TelegramProperties props) {
		this.client = client;
		this.bot = bot;
		this.props = props;
	}

	@Override
	public void start() {
		if (!client.configured()) {
			log.info("Telegram desativado (TELEGRAM_BOT_TOKEN vazio).");
			return;
		}
		running = true;
		thread = Thread.ofPlatform().name("telegram-poller").daemon().start(this::loop);
		log.info("Telegram: long polling iniciado.");
	}

	private void loop() {
		long backoff = 1_000;
		int timeout = (int) props.pollTimeout().toSeconds();
		while (running) {
			try {
				List<Update> updates = client.getUpdates(offset, timeout);
				backoff = 1_000;
				for (Update u : updates) {
					offset = Math.max(offset, u.updateId() + 1);
					bot.handle(u);
				}
			}
			catch (TelegramException ex) {
				if (!running) {
					break;
				}
				log.warn("Telegram: {} — nova tentativa em {} s", ex.getMessage(), backoff / 1000);
				sleep(backoff);
				backoff = Math.min(backoff * 2, 60_000);
			}
			catch (RuntimeException ex) {
				log.error("Telegram: erro inesperado no polling ({})", ex.getClass().getSimpleName(), ex);
				sleep(backoff);
				backoff = Math.min(backoff * 2, 60_000);
			}
		}
	}

	private void sleep(long millis) {
		try {
			Thread.sleep(millis);
		}
		catch (InterruptedException ex) {
			Thread.currentThread().interrupt();
			running = false;
		}
	}

	@Override
	public void stop() {
		running = false;
		if (thread != null) {
			thread.interrupt();
		}
	}

	@Override
	public boolean isRunning() {
		return running;
	}
}
