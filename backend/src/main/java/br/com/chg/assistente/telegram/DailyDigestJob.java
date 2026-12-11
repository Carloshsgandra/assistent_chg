package br.com.chg.assistente.telegram;

import java.time.LocalDate;
import java.time.ZonedDateTime;
import java.time.Clock;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import br.com.chg.assistente.users.UserService;

/**
 * Envia o resumo do dia no horário escolhido (fuso do usuário), uma vez por dia. Se o servidor estava fora do ar
 * no horário, envia até 3 horas depois; passado isso, pula o dia em vez de mandar um resumo fora de hora.
 */
@Component
class DailyDigestJob {

	private static final Logger log = LoggerFactory.getLogger(DailyDigestJob.class);
	static final int GRACE_HOURS = 3;

	private final TelegramClient client;
	private final TelegramLinkRepository links;
	private final TelegramBot bot;
	private final UserService users;
	private final Clock clock;
	private final TransactionTemplate tx;

	DailyDigestJob(TelegramClient client, TelegramLinkRepository links, TelegramBot bot, UserService users, Clock clock,
			TransactionTemplate tx) {
		this.client = client;
		this.links = links;
		this.bot = bot;
		this.users = users;
		this.clock = clock;
		this.tx = tx;
	}

	@Scheduled(fixedDelay = 300_000, initialDelay = 60_000)
	void run() {
		if (!client.configured()) {
			return;
		}
		for (TelegramLink link : links.findByNotifyDailyTrue()) {
			try {
				sendIfDue(link);
			}
			catch (RuntimeException ex) {
				log.warn("Telegram: resumo diário não enviado para a conta {} ({})", link.getUserId(),
						ex.getClass().getSimpleName());
			}
		}
	}

	/** Retorna true se enviou. */
	boolean sendIfDue(TelegramLink link) {
		ZonedDateTime now = ZonedDateTime.now(clock.withZone(users.zone(link.getUserId())));
		LocalDate today = now.toLocalDate();
		int hour = now.getHour();
		if (today.equals(link.getLastDigestOn()) || hour < link.getDailyHour()
				|| hour >= link.getDailyHour() + GRACE_HOURS) {
			return false;
		}
		client.sendMessage(link.getChatId(), bot.today(link.getUserId()), null);
		tx.executeWithoutResult(s -> links.findById(link.getId()).ifPresent(l -> l.digestSent(today)));
		return true;
	}
}
