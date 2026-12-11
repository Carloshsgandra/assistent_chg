package br.com.chg.assistente.studies;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import br.com.chg.assistente.shared.domain.DateRange;
import br.com.chg.assistente.shared.web.ApiException;
import br.com.chg.assistente.studies.StudyDtos.ReviewResponse;
import br.com.chg.assistente.studies.StudyDtos.SessionRequest;
import br.com.chg.assistente.studies.StudyDtos.SessionResponse;
import br.com.chg.assistente.users.UserService;

/** Sessões de estudo e revisões espaçadas. */
@Service
public class SessionService {

	private final StudySessionRepository sessions;
	private final ReviewRepository reviews;
	private final SubjectService subjects;
	private final UserService users;

	SessionService(StudySessionRepository sessions, ReviewRepository reviews, SubjectService subjects,
			UserService users) {
		this.sessions = sessions;
		this.reviews = reviews;
		this.subjects = subjects;
		this.users = users;
	}

	@Transactional(readOnly = true)
	public List<SessionResponse> list(UUID userId, LocalDate from, LocalDate to, UUID subjectId) {
		LocalDate today = users.today(userId);
		DateRange range = DateRange.of(from == null ? today.minusDays(29) : from, to == null ? today : to, 366);
		List<StudySession> list = sessions
			.findByUserIdAndDayBetweenOrderByDayDescCreatedAtDesc(userId, range.from(), range.to())
			.stream()
			.filter(s -> subjectId == null || subjectId.equals(s.getSubjectId()))
			.toList();
		return toResponses(userId, list);
	}

	@Transactional
	public SessionResponse create(UUID userId, SessionRequest request) {
		LocalDate date = validate(userId, request);
		StudySession s = sessions.save(new StudySession(userId, request, date));
		if (request.scheduleReviews()) {
			for (int days : Review.INTERVALS) {
				reviews.save(new Review(userId, s.getId(), date.plusDays(days)));
			}
		}
		return toResponses(userId, List.of(s)).getFirst();
	}

	@Transactional
	public SessionResponse update(UUID userId, UUID id, SessionRequest request) {
		LocalDate date = validate(userId, request);
		StudySession s = require(userId, id);
		s.apply(request, date);
		return toResponses(userId, List.of(s)).getFirst();
	}

	@Transactional
	public void delete(UUID userId, UUID id) {
		sessions.delete(require(userId, id));
	}

	@Transactional(readOnly = true)
	public List<ReviewResponse> reviewsDue(UUID userId) {
		LocalDate today = users.today(userId);
		List<Review> due = reviews.findPendingUntil(userId, today);
		if (due.isEmpty()) {
			return List.of();
		}
		Map<UUID, StudySession> byId = sessions.findAllById(due.stream().map(Review::getSessionId).toList())
			.stream()
			.collect(Collectors.toMap(StudySession::getId, s -> s));
		Map<UUID, Subject> subjectsById = subjects.byId(userId);
		return due.stream().map(r -> {
			StudySession s = byId.get(r.getSessionId());
			Subject subject = subjectsById.get(s.getSubjectId());
			return new ReviewResponse(r.getId(), s.getId(), s.getSubjectId(), subject == null ? null : subject.getName(),
					s.getContent(), r.getDueDate(), r.getDueDate().isBefore(today));
		}).toList();
	}

	/** Marca a revisão como feita. O tempo gasto, se quiser, é registrado como uma nova sessão do tipo REVIEW. */
	@Transactional
	public void completeReview(UUID userId, UUID reviewId) {
		Review r = reviews.findByIdAndUserId(reviewId, userId)
			.orElseThrow(() -> ApiException.notFound("REVIEW_NOT_FOUND", "Revisão não encontrada."));
		if (r.getDoneAt() != null) {
			throw ApiException.conflict("REVIEW_DONE", "Esta revisão já foi feita.");
		}
		r.complete();
	}

	List<StudySession> between(UUID userId, LocalDate from, LocalDate to) {
		return sessions.findByUserIdAndDayBetweenOrderByDayDescCreatedAtDesc(userId, from, to);
	}

	List<StudySession> all(UUID userId) {
		return sessions.findByUserIdOrderByDayDesc(userId);
	}

	private LocalDate validate(UUID userId, SessionRequest r) {
		subjects.requireForReference(userId, r.subjectId());
		LocalDate today = users.today(userId);
		LocalDate date = r.date() == null ? today : r.date();
		if (date.isAfter(today)) {
			throw ApiException.badRequest("FUTURE_DATE", "Registre só o que já foi estudado.");
		}
		return date;
	}

	private StudySession require(UUID userId, UUID id) {
		return sessions.findByIdAndUserId(id, userId)
			.orElseThrow(() -> ApiException.notFound("SESSION_NOT_FOUND", "Sessão não encontrada."));
	}

	private List<SessionResponse> toResponses(UUID userId, List<StudySession> list) {
		if (list.isEmpty()) {
			return List.of();
		}
		Map<UUID, Subject> byId = subjects.byId(userId);
		Map<UUID, Long> pending = reviews.findBySessionIdInAndDoneAtIsNull(list.stream().map(StudySession::getId).toList())
			.stream()
			.collect(Collectors.groupingBy(Review::getSessionId, Collectors.counting()));
		return list.stream().map(s -> {
			Subject subject = byId.get(s.getSubjectId());
			return new SessionResponse(s.getId(), s.getSubjectId(), subject == null ? null : subject.getName(),
					s.getDay(), s.getMinutes(), s.getKind(), s.getContent(), s.getNotes(),
					pending.getOrDefault(s.getId(), 0L).intValue());
		}).toList();
	}
}
