package br.com.chg.assistente.studies;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

import br.com.chg.assistente.shared.domain.OwnedEntity;
import br.com.chg.assistente.shared.domain.Texts;
import br.com.chg.assistente.studies.StudyDtos.AssessmentKind;
import br.com.chg.assistente.studies.StudyDtos.AssessmentRequest;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;

/** Prova, trabalho ou entrega com prazo, peso e nota. */
@Entity
@Table(name = "study_assessments")
public class Assessment extends OwnedEntity {

	@Column(name = "subject_id", nullable = false)
	private UUID subjectId;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 12)
	private AssessmentKind kind;

	@Column(nullable = false, length = 160)
	private String title;

	@Column(name = "due_date", nullable = false)
	private LocalDate dueDate;

	@Column(precision = 5, scale = 2)
	private BigDecimal weight;

	@Column(precision = 6, scale = 2)
	private BigDecimal grade;

	@Column(name = "max_grade", precision = 6, scale = 2)
	private BigDecimal maxGrade;

	private boolean done;

	private String notes;

	protected Assessment() {
	}

	Assessment(UUID userId, AssessmentRequest request) {
		super(userId);
		apply(request);
	}

	void apply(AssessmentRequest r) {
		subjectId = r.subjectId();
		kind = r.kind();
		title = r.title().trim();
		dueDate = r.dueDate();
		weight = r.weight();
		grade = r.grade();
		maxGrade = r.maxGrade();
		// Ter nota implica estar concluída.
		done = r.done() || r.grade() != null;
		notes = Texts.clean(r.notes());
	}

	public UUID getSubjectId() {
		return subjectId;
	}

	public AssessmentKind getKind() {
		return kind;
	}

	public String getTitle() {
		return title;
	}

	public LocalDate getDueDate() {
		return dueDate;
	}

	public BigDecimal getWeight() {
		return weight;
	}

	public BigDecimal getGrade() {
		return grade;
	}

	public BigDecimal getMaxGrade() {
		return maxGrade;
	}

	public boolean isDone() {
		return done;
	}

	public String getNotes() {
		return notes;
	}
}
