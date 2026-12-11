package br.com.chg.assistente.studies;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import br.com.chg.assistente.shared.web.ApiException;
import br.com.chg.assistente.studies.StudyDtos.AssessmentRequest;
import br.com.chg.assistente.studies.StudyDtos.AssessmentResponse;
import br.com.chg.assistente.users.UserService;

@Service
public class AssessmentService {

	private final AssessmentRepository assessments;
	private final SubjectService subjects;
	private final UserService users;

	AssessmentService(AssessmentRepository assessments, SubjectService subjects, UserService users) {
		this.assessments = assessments;
		this.subjects = subjects;
		this.users = users;
	}

	@Transactional(readOnly = true)
	public List<AssessmentResponse> list(UUID userId, UUID subjectId) {
		Map<UUID, Subject> byId = subjects.byId(userId);
		LocalDate today = users.today(userId);
		return assessments.findByUserIdOrderByDueDateAsc(userId)
			.stream()
			.filter(a -> subjectId == null || subjectId.equals(a.getSubjectId()))
			.map(a -> toResponse(a, byId, today))
			.toList();
	}

	@Transactional
	public AssessmentResponse create(UUID userId, AssessmentRequest request) {
		validate(userId, request);
		return toResponse(userId, assessments.save(new Assessment(userId, request)));
	}

	@Transactional
	public AssessmentResponse update(UUID userId, UUID id, AssessmentRequest request) {
		validate(userId, request);
		Assessment a = require(userId, id);
		a.apply(request);
		return toResponse(userId, a);
	}

	@Transactional
	public void delete(UUID userId, UUID id) {
		assessments.delete(require(userId, id));
	}

	List<Assessment> all(UUID userId) {
		return assessments.findByUserIdOrderByDueDateAsc(userId);
	}

	private void validate(UUID userId, AssessmentRequest r) {
		subjects.requireForReference(userId, r.subjectId());
		if (r.grade() != null && r.maxGrade() == null) {
			throw ApiException.badRequest("MAX_GRADE_REQUIRED", "Informe a nota máxima para registrar a nota.");
		}
		if (r.grade() != null && r.grade().compareTo(r.maxGrade()) > 0) {
			throw ApiException.badRequest("GRADE_ABOVE_MAX", "A nota não pode ser maior que a nota máxima.");
		}
	}

	private Assessment require(UUID userId, UUID id) {
		return assessments.findByIdAndUserId(id, userId)
			.orElseThrow(() -> ApiException.notFound("ASSESSMENT_NOT_FOUND", "Avaliação não encontrada."));
	}

	private AssessmentResponse toResponse(UUID userId, Assessment a) {
		return toResponse(a, subjects.byId(userId), users.today(userId));
	}

	static AssessmentResponse toResponse(Assessment a, Map<UUID, Subject> byId, LocalDate today) {
		Subject s = byId.get(a.getSubjectId());
		return new AssessmentResponse(a.getId(), a.getSubjectId(), s == null ? null : s.getName(), a.getKind(),
				a.getTitle(), a.getDueDate(), a.getWeight(), a.getGrade(), a.getMaxGrade(), a.isDone(), a.getNotes(),
				!a.isDone() && a.getDueDate().isBefore(today));
	}
}
