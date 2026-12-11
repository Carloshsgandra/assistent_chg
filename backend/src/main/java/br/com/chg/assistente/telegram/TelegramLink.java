package br.com.chg.assistente.telegram;

import java.time.LocalDate;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;

import br.com.chg.assistente.shared.domain.OwnedEntity;

/** Vínculo entre uma conta e um chat privado do Telegram (no máximo um por conta e um por chat). */
@Entity
@Table(name = "telegram_links")
class TelegramLink extends OwnedEntity {

	@Column(name = "chat_id", nullable = false)
	private long chatId;

	@Column(length = 64)
	private String username;

	@Column(name = "conversation_id")
	private UUID conversationId;

	@Column(name = "notify_daily", nullable = false)
	private boolean notifyDaily = true;

	@Column(name = "daily_hour", nullable = false)
	private int dailyHour = 7;

	@Column(name = "last_digest_on")
	private LocalDate lastDigestOn;

	protected TelegramLink() {
	}

	TelegramLink(UUID userId, long chatId, String username) {
		super(userId);
		this.chatId = chatId;
		this.username = username;
	}

	long getChatId() {
		return chatId;
	}

	String getUsername() {
		return username;
	}

	void setUsername(String username) {
		this.username = username;
	}

	UUID getConversationId() {
		return conversationId;
	}

	void setConversationId(UUID conversationId) {
		this.conversationId = conversationId;
	}

	boolean isNotifyDaily() {
		return notifyDaily;
	}

	int getDailyHour() {
		return dailyHour;
	}

	void settings(boolean notifyDaily, int dailyHour) {
		this.notifyDaily = notifyDaily;
		this.dailyHour = dailyHour;
	}

	LocalDate getLastDigestOn() {
		return lastDigestOn;
	}

	void digestSent(LocalDate day) {
		this.lastDigestOn = day;
	}
}
