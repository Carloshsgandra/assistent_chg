package br.com.chg.assistente.telegram;

import java.time.Duration;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties("app.telegram")
public record TelegramProperties(String botToken, String apiBase, Duration pollTimeout, Duration pairingTtl) {

	public TelegramProperties {
		apiBase = apiBase == null || apiBase.isBlank() ? "https://api.telegram.org" : apiBase;
		pollTimeout = pollTimeout == null ? Duration.ofSeconds(25) : pollTimeout;
		pairingTtl = pairingTtl == null ? Duration.ofMinutes(10) : pairingTtl;
	}

	public boolean configured() {
		return botToken != null && !botToken.isBlank();
	}

	@Override
	public String toString() {
		return "TelegramProperties[configured=" + configured() + "]";
	}
}
