package br.com.chg.assistente.studies;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import br.com.chg.assistente.dashboard.AlertSource;
import br.com.chg.assistente.dashboard.DashboardResponse.Alert;

/** Provas/trabalhos nos próximos 3 dias ou com prazo vencido e revisões espaçadas pendentes. */
@Component
@Order(20)
class StudyAlerts implements AlertSource {

	static final int SOON_DAYS = 3;

	private final AssessmentRepository assessments;
	private final ReviewRepository reviews;

	StudyAlerts(AssessmentRepository assessments, ReviewRepository reviews) {
		this.assessments = assessments;
		this.reviews = reviews;
	}

	@Override
	@Transactional(readOnly = true)
	public List<Alert> alerts(UUID userId, LocalDate today) {
		List<Alert> alerts = new ArrayList<>();
		List<Assessment> open = assessments.findByUserIdOrderByDueDateAsc(userId)
			.stream()
			.filter(a -> !a.isDone() && !a.getDueDate().isAfter(today.plusDays(SOON_DAYS)))
			.toList();
		long late = open.stream().filter(a -> a.getDueDate().isBefore(today)).count();
		long soon = open.size() - late;
		if (soon > 0) {
			Assessment next = open.stream().filter(a -> !a.getDueDate().isBefore(today)).findFirst().orElseThrow();
			alerts.add(new Alert("ASSESSMENTS_SOON", "WARNING",
					soon == 1 ? "“" + next.getTitle() + "” é em até " + SOON_DAYS + " dias."
							: soon + " provas/trabalhos nos próximos " + SOON_DAYS + " dias.",
					"/estudos?aba=avaliacoes"));
		}
		if (late > 0) {
			alerts.add(new Alert("ASSESSMENTS_LATE", "INFO",
					late + (late == 1 ? " avaliação passou" : " avaliações passaram")
							+ " da data sem ser marcada como feita. Registre a nota ou marque como entregue.",
					"/estudos?aba=avaliacoes"));
		}
		int due = reviews.findPendingUntil(userId, today).size();
		if (due > 0) {
			alerts.add(new Alert("REVIEWS_DUE", "INFO",
					(due == 1 ? "1 revisão de estudo pendente." : due + " revisões de estudo pendentes."),
					"/estudos"));
		}
		return alerts;
	}
}
