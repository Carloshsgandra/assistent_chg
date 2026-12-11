package br.com.chg.assistente.studies;

import java.util.UUID;

import br.com.chg.assistente.shared.domain.OwnedEntity;
import br.com.chg.assistente.shared.domain.Texts;
import br.com.chg.assistente.studies.StudyDtos.SubjectKind;
import br.com.chg.assistente.studies.StudyDtos.SubjectRequest;
import br.com.chg.assistente.studies.StudyDtos.SubjectResponse;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;

/** Disciplina da faculdade ou área de estudo (programação, idioma…). */
@Entity
@Table(name = "study_subjects")
public class Subject extends OwnedEntity {

	@Column(nullable = false, length = 120)
	private String name;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 12)
	private SubjectKind kind;

	private String term;

	private String teacher;

	@Column(name = "weekly_goal_minutes")
	private Integer weeklyGoalMinutes;

	private Integer level;

	@Column(name = "target_level")
	private Integer targetLevel;

	private boolean archived;

	private String notes;

	protected Subject() {
	}

	Subject(UUID userId, SubjectRequest request) {
		super(userId);
		apply(request);
	}

	void apply(SubjectRequest r) {
		name = r.name().trim();
		kind = r.kind();
		term = Texts.clean(r.term());
		teacher = Texts.clean(r.teacher());
		weeklyGoalMinutes = r.weeklyGoalMinutes();
		level = r.level();
		targetLevel = r.targetLevel();
		archived = r.archived();
		notes = Texts.clean(r.notes());
	}

	SubjectResponse toResponse() {
		return new SubjectResponse(getId(), name, kind, term, teacher, weeklyGoalMinutes, level, targetLevel, archived,
				notes);
	}

	public String getName() {
		return name;
	}

	public boolean isArchived() {
		return archived;
	}

	public Integer getWeeklyGoalMinutes() {
		return weeklyGoalMinutes;
	}

	public Integer getLevel() {
		return level;
	}

	public Integer getTargetLevel() {
		return targetLevel;
	}
}
