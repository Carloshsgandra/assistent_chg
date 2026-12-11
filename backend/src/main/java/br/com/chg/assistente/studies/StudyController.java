package br.com.chg.assistente.studies;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import br.com.chg.assistente.shared.security.CurrentUser;
import br.com.chg.assistente.studies.StudyDtos.AssessmentRequest;
import br.com.chg.assistente.studies.StudyDtos.AssessmentResponse;
import br.com.chg.assistente.studies.StudyDtos.MaterialRequest;
import br.com.chg.assistente.studies.StudyDtos.MaterialResponse;
import br.com.chg.assistente.studies.StudyDtos.Overview;
import br.com.chg.assistente.studies.StudyDtos.ReviewResponse;
import br.com.chg.assistente.studies.StudyDtos.SessionRequest;
import br.com.chg.assistente.studies.StudyDtos.SessionResponse;
import br.com.chg.assistente.studies.StudyDtos.SubjectRequest;
import br.com.chg.assistente.studies.StudyDtos.SubjectResponse;
import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/studies")
public class StudyController {

	private final SubjectService subjects;
	private final AssessmentService assessments;
	private final SessionService sessions;
	private final StudyOverviewService overview;

	StudyController(SubjectService subjects, AssessmentService assessments, SessionService sessions,
			StudyOverviewService overview) {
		this.subjects = subjects;
		this.assessments = assessments;
		this.sessions = sessions;
		this.overview = overview;
	}

	@GetMapping("/overview")
	public Overview overview(@AuthenticationPrincipal Jwt jwt) {
		return overview.overview(CurrentUser.id(jwt));
	}

	@GetMapping("/subjects")
	public List<SubjectResponse> subjects(@AuthenticationPrincipal Jwt jwt) {
		return subjects.list(CurrentUser.id(jwt));
	}

	@PostMapping("/subjects")
	@ResponseStatus(HttpStatus.CREATED)
	public SubjectResponse createSubject(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody SubjectRequest request) {
		return subjects.create(CurrentUser.id(jwt), request);
	}

	@PostMapping("/subjects/programming-areas")
	@ResponseStatus(HttpStatus.CREATED)
	public List<SubjectResponse> createProgrammingAreas(@AuthenticationPrincipal Jwt jwt) {
		return subjects.createProgrammingAreas(CurrentUser.id(jwt));
	}

	@PutMapping("/subjects/{id}")
	public SubjectResponse updateSubject(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
			@Valid @RequestBody SubjectRequest request) {
		return subjects.update(CurrentUser.id(jwt), id, request);
	}

	@DeleteMapping("/subjects/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void deleteSubject(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
		subjects.delete(CurrentUser.id(jwt), id);
	}

	@GetMapping("/assessments")
	public List<AssessmentResponse> assessments(@AuthenticationPrincipal Jwt jwt,
			@RequestParam(required = false) UUID subjectId) {
		return assessments.list(CurrentUser.id(jwt), subjectId);
	}

	@PostMapping("/assessments")
	@ResponseStatus(HttpStatus.CREATED)
	public AssessmentResponse createAssessment(@AuthenticationPrincipal Jwt jwt,
			@Valid @RequestBody AssessmentRequest request) {
		return assessments.create(CurrentUser.id(jwt), request);
	}

	@PutMapping("/assessments/{id}")
	public AssessmentResponse updateAssessment(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
			@Valid @RequestBody AssessmentRequest request) {
		return assessments.update(CurrentUser.id(jwt), id, request);
	}

	@DeleteMapping("/assessments/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void deleteAssessment(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
		assessments.delete(CurrentUser.id(jwt), id);
	}

	@GetMapping("/sessions")
	public List<SessionResponse> sessions(@AuthenticationPrincipal Jwt jwt,
			@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
			@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
			@RequestParam(required = false) UUID subjectId) {
		return sessions.list(CurrentUser.id(jwt), from, to, subjectId);
	}

	@PostMapping("/sessions")
	@ResponseStatus(HttpStatus.CREATED)
	public SessionResponse createSession(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody SessionRequest request) {
		return sessions.create(CurrentUser.id(jwt), request);
	}

	@PutMapping("/sessions/{id}")
	public SessionResponse updateSession(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
			@Valid @RequestBody SessionRequest request) {
		return sessions.update(CurrentUser.id(jwt), id, request);
	}

	@DeleteMapping("/sessions/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void deleteSession(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
		sessions.delete(CurrentUser.id(jwt), id);
	}

	@GetMapping("/reviews")
	public List<ReviewResponse> reviews(@AuthenticationPrincipal Jwt jwt) {
		return sessions.reviewsDue(CurrentUser.id(jwt));
	}

	@PostMapping("/reviews/{id}/complete")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void completeReview(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
		sessions.completeReview(CurrentUser.id(jwt), id);
	}

	@GetMapping("/materials")
	public List<MaterialResponse> materials(@AuthenticationPrincipal Jwt jwt) {
		return subjects.materials(CurrentUser.id(jwt));
	}

	@PostMapping("/materials")
	@ResponseStatus(HttpStatus.CREATED)
	public MaterialResponse createMaterial(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody MaterialRequest request) {
		return subjects.createMaterial(CurrentUser.id(jwt), request);
	}

	@PutMapping("/materials/{id}")
	public MaterialResponse updateMaterial(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
			@Valid @RequestBody MaterialRequest request) {
		return subjects.updateMaterial(CurrentUser.id(jwt), id, request);
	}

	@DeleteMapping("/materials/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void deleteMaterial(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
		subjects.deleteMaterial(CurrentUser.id(jwt), id);
	}
}
