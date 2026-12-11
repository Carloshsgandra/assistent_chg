package br.com.chg.assistente.studies;

import java.util.Map;
import java.util.UUID;

import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

import br.com.chg.assistente.shared.privacy.PersonalDataExporter;

@Component
@Order(21)
class StudyDataExporter implements PersonalDataExporter {

	private final SubjectService subjects;
	private final AssessmentService assessments;
	private final SessionService sessions;
	private final ReviewRepository reviews;

	StudyDataExporter(SubjectService subjects, AssessmentService assessments, SessionService sessions,
			ReviewRepository reviews) {
		this.subjects = subjects;
		this.assessments = assessments;
		this.sessions = sessions;
		this.reviews = reviews;
	}

	@Override
	public String section() {
		return "studies";
	}

	@Override
	public Object export(UUID userId) {
		var bySubject = subjects.byId(userId);
		return Map.of("subjects", subjects.list(userId), "assessments", assessments.list(userId, null), "sessions",
				sessions.all(userId)
					.stream()
					.map(s -> Map.of("id", s.getId(), "subjectId", s.getSubjectId(), "subject",
							bySubject.get(s.getSubjectId()).getName(), "date", s.getDay(), "minutes", s.getMinutes(),
							"kind", s.getKind(), "content", s.getContent()))
					.toList(),
				"reviews",
				reviews.findByUserId(userId)
					.stream()
					.map(r -> Map.of("sessionId", r.getSessionId(), "dueDate", r.getDueDate(), "done",
							r.getDoneAt() != null))
					.toList(),
				"materials", subjects.materials(userId));
	}
}
