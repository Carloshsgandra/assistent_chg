package br.com.chg.assistente.telegram;

import java.time.Instant;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;

public final class TelegramDtos {

	private TelegramDtos() {
	}

	/** configured: o servidor tem token de bot. linked: esta conta está vinculada a um chat. */
	public record Status(boolean configured, String botUsername, boolean linked, String username, Instant linkedAt,
			boolean notifyDaily, int dailyHour, boolean assistantAvailable) {
	}

	/** deepLink só existe quando o @username do bot é conhecido. */
	public record PairingResponse(String code, Instant expiresAt, String deepLink) {
	}

	public record SettingsRequest(boolean notifyDaily,
			@Min(value = 0, message = "Hora entre 0 e 23.") @Max(value = 23, message = "Hora entre 0 e 23.") int dailyHour) {
	}
}
