package br.com.chg.assistente.assistant;

import java.time.Duration;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Configuração do assistente. A chave vem só do ambiente (ANTHROPIC_API_KEY); sem ela o assistente fica
 * desativado e o resto do sistema funciona normalmente.
 */
@ConfigurationProperties("app.assistant")
public record AssistantProperties(String apiKey, String model, String effort, int maxTokens, int maxToolRounds,
		int historyMessages, Duration timeout, int maxMessagesPerHour) {

	public AssistantProperties {
		model = model == null || model.isBlank() ? "claude-opus-5-5" : model;
		effort = effort == null || effort.isBlank() ? "medium" : effort;
		maxTokens = maxTokens <= 0 ? 16000 : maxTokens;
		maxToolRounds = maxToolRounds <= 0 ? 8 : maxToolRounds;
		historyMessages = historyMessages <= 0 ? 20 : historyMessages;
		timeout = timeout == null ? Duration.ofMinutes(3) : timeout;
		maxMessagesPerHour = maxMessagesPerHour <= 0 ? 30 : maxMessagesPerHour;
	}

	public boolean configured() {
		return apiKey != null && !apiKey.isBlank();
	}

	@Override
	public String toString() {
		// Nunca expor a chave em logs.
		return "AssistantProperties[model=" + model + ", effort=" + effort + ", configured=" + configured() + "]";
	}
}
