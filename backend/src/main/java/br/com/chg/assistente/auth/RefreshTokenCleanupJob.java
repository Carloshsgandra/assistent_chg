package br.com.chg.assistente.auth;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** Remove diariamente tokens expirados ou revogados há mais de 7 dias (mantidos até lá para detectar reuso). */
@Component
class RefreshTokenCleanupJob {

	private static final Logger log = LoggerFactory.getLogger(RefreshTokenCleanupJob.class);
	private static final Duration RETENTION = Duration.ofDays(7);

	private final RefreshTokenRepository repository;
	private final Clock clock;

	RefreshTokenCleanupJob(RefreshTokenRepository repository, Clock clock) {
		this.repository = repository;
		this.clock = clock;
	}

	@Scheduled(cron = "0 30 3 * * *")
	@Transactional
	void cleanup() {
		int removed = repository.deleteStale(Instant.now(clock).minus(RETENTION));
		if (removed > 0) {
			log.info("Refresh tokens antigos removidos: {}", removed);
		}
	}
}
