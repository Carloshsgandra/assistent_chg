package br.com.chg.assistente.studies;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import br.com.chg.assistente.studies.StudyDtos.AssessmentResponse;
import br.com.chg.assistente.studies.StudyDtos.Overview;
import br.com.chg.assistente.studies.StudyDtos.SubjectResponse;
import br.com.chg.assistente.studies.StudyDtos.SubjectStats;
import br.com.chg.assistente.studies.StudyDtos.WeekPoint;
import br.com.chg.assistente.users.UserService;

/** Visão geral: tempo na semana × meta, provas próximas, revisões vencidas e lacunas de nível. */
@Service
public class StudyOverviewService {

	static final int WEEKS = 8;
	static final int UPCOMING_DAYS = 30;

	private final SubjectService subjects;
	private final AssessmentService assessments;
	private final SessionService sessions;
	private final MaterialRepository materials;
	private final UserService users;

	StudyOverviewService(SubjectService subjects, AssessmentService assessments, SessionService sessions,
			MaterialRepository materials, UserService users) {
		this.subjects = subjects;
		this.assessments = assessments;
		this.sessions = sessions;
		this.materials = materials;
		this.users = users;
	}

	@Transactional(readOnly = true)
	public Overview overview(UUID userId) {
		LocalDate today = users.today(userId);
		LocalDate weekStart = today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
		LocalDate firstWeek = weekStart.minusWeeks(WEEKS - 1L);
		LocalDate from = firstWeek.isBefore(today.minusDays(27)) ? firstWeek : today.minusDays(27);
		List<StudySession> recent = sessions.between(userId, from, today);
		Map<UUID, Subject> byId = subjects.byId(userId);
		List<Assessment> allAssessments = assessments.all(userId);
		Map<UUID, Long> materialCount = materials.findByUserIdOrderByCreatedAtAsc(userId)
			.stream()
			.collect(Collectors.groupingBy(Material::getSubjectId, Collectors.counting()));

		List<SubjectStats> stats = byId.values()
			.stream()
			.filter(s -> !s.isArchived())
			.sorted(Comparator.comparing(Subject::getName, String.CASE_INSENSITIVE_ORDER))
			.map(s -> {
				int week = minutes(recent, s.getId(), weekStart, today);
				int last28 = minutes(recent, s.getId(), today.minusDays(27), today);
				List<Assessment> of = allAssessments.stream().filter(a -> a.getSubjectId().equals(s.getId())).toList();
				AssessmentResponse next = of.stream()
					.filter(a -> !a.isDone())
					.findFirst()
					.map(a -> AssessmentService.toResponse(a, byId, today))
					.orElse(null);
				return new SubjectStats(s.toResponse(), week, s.getWeeklyGoalMinutes(), last28, average(of), next,
						materialCount.getOrDefault(s.getId(), 0L).intValue());
			})
			.toList();

		List<WeekPoint> weeks = new ArrayList<>();
		for (LocalDate w = firstWeek; !w.isAfter(weekStart); w = w.plusWeeks(1)) {
			LocalDate start = w;
			int total = recent.stream()
				.filter(s -> !s.getDay().isBefore(start) && !s.getDay().isAfter(start.plusDays(6)))
				.mapToInt(StudySession::getMinutes)
				.sum();
			weeks.add(new WeekPoint(w, total));
		}

		List<AssessmentResponse> upcoming = allAssessments.stream()
			.filter(a -> !a.isDone() && !a.getDueDate().isAfter(today.plusDays(UPCOMING_DAYS)))
			.map(a -> AssessmentService.toResponse(a, byId, today))
			.toList();

		List<SubjectResponse> gaps = byId.values()
			.stream()
			.filter(s -> !s.isArchived() && s.getLevel() != null && s.getTargetLevel() != null
					&& s.getTargetLevel() > s.getLevel())
			.sorted(Comparator.comparingInt((Subject s) -> s.getTargetLevel() - s.getLevel()).reversed())
			.map(Subject::toResponse)
			.toList();

		int weekTotal = stats.stream().mapToInt(SubjectStats::minutesThisWeek).sum();
		int goal = stats.stream()
			.map(SubjectStats::weeklyGoalMinutes)
			.filter(g -> g != null)
			.mapToInt(Integer::intValue)
			.sum();
		return new Overview(weekStart, weekTotal, goal, stats, upcoming, sessions.reviewsDue(userId), weeks, gaps);
	}

	private static int minutes(List<StudySession> list, UUID subjectId, LocalDate from, LocalDate to) {
		return list.stream()
			.filter(s -> s.getSubjectId().equals(subjectId) && !s.getDay().isBefore(from) && !s.getDay().isAfter(to))
			.mapToInt(StudySession::getMinutes)
			.sum();
	}

	/** Média ponderada (peso 1 quando ausente) das notas, normalizada para 0–10. */
	static BigDecimal average(List<Assessment> list) {
		BigDecimal sum = BigDecimal.ZERO;
		BigDecimal weights = BigDecimal.ZERO;
		for (Assessment a : list) {
			if (a.getGrade() == null || a.getMaxGrade() == null) {
				continue;
			}
			BigDecimal w = a.getWeight() == null ? BigDecimal.ONE : a.getWeight();
			BigDecimal normalized = a.getGrade().multiply(BigDecimal.TEN).divide(a.getMaxGrade(), 6, RoundingMode.HALF_UP);
			sum = sum.add(normalized.multiply(w));
			weights = weights.add(w);
		}
		return weights.signum() == 0 ? null : sum.divide(weights, 1, RoundingMode.HALF_UP);
	}
}
