package br.com.chg.assistente.studies;

import java.time.LocalDate;
import java.util.UUID;

import br.com.chg.assistente.shared.domain.OwnedEntity;
import br.com.chg.assistente.shared.domain.Texts;
import br.com.chg.assistente.studies.StudyDtos.SessionKind;
import br.com.chg.assistente.studies.StudyDtos.SessionRequest;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;

/** Registro de tempo estudado e do conteúdo visto. */
@Entity
@Table(name = "study_sessions")
public class StudySession extends OwnedEntity {

	@Column(name = "subject_id", nullable = false)
	private UUID subjectId;

	@Column(nullable = false)
	private LocalDate day;

	@Column(nullable = false)
	private int minutes;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 10)
	private SessionKind kind;

	@Column(nullable = false, length = 300)
	private String content;

	private String notes;

	protected StudySession() {
	}

	StudySession(UUID userId, SessionRequest request, LocalDate day) {
		super(userId);
		apply(request, day);
	}

	void apply(SessionRequest r, LocalDate date) {
		subjectId = r.subjectId();
		day = date;
		minutes = r.minutes();
		kind = r.kind();
		content = r.content().trim();
		notes = Texts.clean(r.notes());
	}

	public UUID getSubjectId() {
		return subjectId;
	}

	public LocalDate getDay() {
		return day;
	}

	public int getMinutes() {
		return minutes;
	}

	public SessionKind getKind() {
		return kind;
	}

	public String getContent() {
		return content;
	}

	public String getNotes() {
		return notes;
	}
}
