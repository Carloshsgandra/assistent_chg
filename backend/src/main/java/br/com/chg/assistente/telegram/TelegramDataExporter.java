package br.com.chg.assistente.telegram;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import br.com.chg.assistente.shared.privacy.PersonalDataExporter;

@Component
@Order(27)
class TelegramDataExporter implements PersonalDataExporter {

	private final TelegramLinkRepository links;

	TelegramDataExporter(TelegramLinkRepository links) {
		this.links = links;
	}

	@Override
	public String section() {
		return "telegram";
	}

	@Override
	@Transactional(readOnly = true)
	public Object export(UUID userId) {
		return links.findByUserId(userId).<Object>map(l -> {
			Map<String, Object> m = new LinkedHashMap<>();
			m.put("chatId", l.getChatId());
			m.put("username", l.getUsername());
			m.put("linkedAt", l.getCreatedAt());
			m.put("notifyDaily", l.isNotifyDaily());
			m.put("dailyHour", l.getDailyHour());
			m.put("lastDigestOn", l.getLastDigestOn());
			return m;
		}).orElse(Map.of());
	}
}
