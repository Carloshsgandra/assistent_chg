package br.com.chg.assistente.assistant;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.stereotype.Component;

import br.com.chg.assistente.shared.web.ApiException;

/** Janela deslizante de 1 hora por usuário, em memória. Controla custo; reinicia com a aplicação. */
@Component
class ChatRateLimiter {

	private static final Duration WINDOW = Duration.ofHours(1);

	private final Map<UUID, Deque<Instant>> calls = new ConcurrentHashMap<>();
	private final AssistantProperties props;
	private final Clock clock;

	ChatRateLimiter(AssistantProperties props, Clock clock) {
		this.props = props;
		this.clock = clock;
	}

	void acquire(UUID userId) {
		Instant now = Instant.now(clock);
		Deque<Instant> q = calls.computeIfAbsent(userId, k -> new ArrayDeque<>());
		synchronized (q) {
			while (!q.isEmpty() && q.peekFirst().isBefore(now.minus(WINDOW))) {
				q.pollFirst();
			}
			if (q.size() >= props.maxMessagesPerHour()) {
				throw new ApiException(org.springframework.http.HttpStatus.TOO_MANY_REQUESTS, "AI_RATE_LIMIT",
						"Limite de " + props.maxMessagesPerHour() + " mensagens por hora ao assistente atingido.");
			}
			q.addLast(now);
		}
	}
}
