package br.com.chg.assistente.telegram;

import java.time.Clock;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** Remove códigos de pareamento expirados. */
@Component
class PairingCleanupJob {

	private final PairingCodeRepository codes;
	private final Clock clock;

	PairingCleanupJob(PairingCodeRepository codes, Clock clock) {
		this.codes = codes;
		this.clock = clock;
	}

	@Scheduled(cron = "0 15 * * * *")
	@Transactional
	void run() {
		codes.deleteExpired(clock.instant());
	}
}
