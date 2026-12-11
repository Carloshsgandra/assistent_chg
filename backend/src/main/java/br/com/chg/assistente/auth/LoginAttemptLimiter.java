package br.com.chg.assistente.auth;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import br.com.chg.assistente.shared.config.SecurityProperties;

/**
 * Limita tentativas de login falhas por chave (IP e e-mail) numa janela deslizante. Em memória: adequado
 * a uma instância única; com várias instâncias, trocar por um armazenamento compartilhado.
 */
@Component
public class LoginAttemptLimiter {

	private final Map<String, Deque<Instant>> failures = new ConcurrentHashMap<>();
	private final int maxFailures;
	private final Duration window;
	private final Clock clock;

	public LoginAttemptLimiter(SecurityProperties properties, Clock clock) {
		this.maxFailures = properties.loginRateLimit().maxFailures();
		this.window = properties.loginRateLimit().window();
		this.clock = clock;
	}

	public boolean isBlocked(String key) {
		Deque<Instant> attempts = failures.get(key);
		if (attempts == null) {
			return false;
		}
		synchronized (attempts) {
			prune(attempts, Instant.now(clock));
			return attempts.size() >= maxFailures;
		}
	}

	public void recordFailure(String key) {
		Deque<Instant> attempts = failures.computeIfAbsent(key, k -> new ArrayDeque<>());
		synchronized (attempts) {
			Instant now = Instant.now(clock);
			prune(attempts, now);
			attempts.addLast(now);
		}
	}

	public void reset(String key) {
		failures.remove(key);
	}

	@Scheduled(fixedDelay = 600_000)
	void evictExpired() {
		Instant now = Instant.now(clock);
		failures.entrySet().removeIf(e -> {
			synchronized (e.getValue()) {
				prune(e.getValue(), now);
				return e.getValue().isEmpty();
			}
		});
	}

	private void prune(Deque<Instant> attempts, Instant now) {
		Instant limit = now.minus(window);
		while (!attempts.isEmpty() && !attempts.peekFirst().isAfter(limit)) {
			attempts.removeFirst();
		}
	}
}
