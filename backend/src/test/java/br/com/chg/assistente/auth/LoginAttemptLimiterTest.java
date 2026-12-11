package br.com.chg.assistente.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;

import org.junit.jupiter.api.Test;

import br.com.chg.assistente.shared.config.SecurityProperties;

class LoginAttemptLimiterTest {

	/** Relógio controlável para simular a passagem do tempo. */
	static final class MutableClock extends Clock {
		Instant now = Instant.parse("2026-12-10T12:00:00Z");

		@Override
		public ZoneId getZone() {
			return ZoneOffset.UTC;
		}

		@Override
		public Clock withZone(ZoneId zone) {
			return this;
		}

		@Override
		public Instant instant() {
			return now;
		}
	}

	private final MutableClock clock = new MutableClock();

	private final LoginAttemptLimiter limiter = new LoginAttemptLimiter(new SecurityProperties(null, null, true,
			List.of(), new SecurityProperties.LoginRateLimit(3, Duration.ofMinutes(15))), clock);

	@Test
	void blocksAfterMaxFailuresWithinWindow() {
		limiter.recordFailure("k");
		limiter.recordFailure("k");
		assertThat(limiter.isBlocked("k")).isFalse();
		limiter.recordFailure("k");
		assertThat(limiter.isBlocked("k")).isTrue();
		assertThat(limiter.isBlocked("outra")).isFalse();
	}

	@Test
	void unblocksAfterWindowExpires() {
		for (int i = 0; i < 3; i++) {
			limiter.recordFailure("k");
		}
		clock.now = clock.now.plus(Duration.ofMinutes(15));
		assertThat(limiter.isBlocked("k")).isFalse();
	}

	@Test
	void resetClearsFailures() {
		for (int i = 0; i < 3; i++) {
			limiter.recordFailure("k");
		}
		limiter.reset("k");
		assertThat(limiter.isBlocked("k")).isFalse();
	}

	@Test
	void evictionRemovesExpiredKeys() {
		limiter.recordFailure("k");
		clock.now = clock.now.plus(Duration.ofHours(1));
		limiter.evictExpired();
		limiter.recordFailure("k");
		assertThat(limiter.isBlocked("k")).isFalse();
	}
}
