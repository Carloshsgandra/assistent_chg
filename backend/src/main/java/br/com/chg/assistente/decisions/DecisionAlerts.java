package br.com.chg.assistente.decisions;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import br.com.chg.assistente.dashboard.AlertSource;
import br.com.chg.assistente.dashboard.DashboardResponse.Alert;

@Component
@Order(30)
class DecisionAlerts implements AlertSource {

	private final DecisionRepository decisions;

	DecisionAlerts(DecisionRepository decisions) {
		this.decisions = decisions;
	}

	@Override
	@Transactional(readOnly = true)
	public List<Alert> alerts(UUID userId, LocalDate today) {
		long due = decisions.findByUserIdOrderByCreatedAtDesc(userId).stream().filter(d -> d.isReviewDue(today)).count();
		if (due == 0) {
			return List.of();
		}
		return List.of(new Alert("DECISIONS_TO_REVIEW", "INFO",
				(due == 1 ? "1 decisão chegou" : due + " decisões chegaram")
						+ " à data de revisão. Registre o que aconteceu e o que aprendeu.",
				"/decisoes"));
	}
}
