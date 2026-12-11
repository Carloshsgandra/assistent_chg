package br.com.chg.assistente.career;

import java.time.LocalDate;
import java.util.UUID;

import br.com.chg.assistente.career.CareerDtos.SkillKind;
import br.com.chg.assistente.career.CareerDtos.SkillRequest;
import br.com.chg.assistente.shared.domain.OwnedEntity;
import br.com.chg.assistente.shared.domain.Texts;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;

/** Competência técnica ou comportamental com nível autoavaliado de 1 a 5. */
@Entity
@Table(name = "career_skills")
public class Skill extends OwnedEntity {

	@Column(nullable = false, length = 80)
	private String name;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 10)
	private SkillKind kind;

	@Column(nullable = false)
	private int level;

	@Column(name = "target_level", nullable = false)
	private int targetLevel;

	@Column(name = "assessed_on", nullable = false)
	private LocalDate assessedOn;

	private String notes;

	protected Skill() {
	}

	Skill(UUID userId, SkillRequest request, LocalDate today) {
		super(userId);
		apply(request, today);
	}

	/** Retorna true quando o nível mudou (vira um ponto no histórico). */
	boolean apply(SkillRequest r, LocalDate today) {
		boolean changed = assessedOn == null || level != r.level();
		name = r.name().trim();
		kind = r.kind();
		level = r.level();
		targetLevel = r.targetLevel();
		notes = Texts.clean(r.notes());
		if (changed) {
			assessedOn = today;
		}
		return changed;
	}

	public String getName() {
		return name;
	}

	public SkillKind getKind() {
		return kind;
	}

	public int getLevel() {
		return level;
	}

	public int getTargetLevel() {
		return targetLevel;
	}

	public LocalDate getAssessedOn() {
		return assessedOn;
	}

	public String getNotes() {
		return notes;
	}
}
