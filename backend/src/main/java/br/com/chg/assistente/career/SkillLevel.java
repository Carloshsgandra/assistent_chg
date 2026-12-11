package br.com.chg.assistente.career;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/** Ponto do histórico de autoavaliação de uma competência. */
@Entity
@Table(name = "career_skill_history")
public class SkillLevel {

	@Id
	private UUID id;

	@Column(name = "skill_id", nullable = false, updatable = false)
	private UUID skillId;

	@Column(nullable = false)
	private LocalDate day;

	@Column(nullable = false)
	private int level;

	@Column(name = "created_at", nullable = false, updatable = false)
	private Instant createdAt;

	protected SkillLevel() {
	}

	SkillLevel(UUID skillId, LocalDate day, int level) {
		this.id = UUID.randomUUID();
		this.skillId = skillId;
		this.day = day;
		this.level = level;
		this.createdAt = Instant.now();
	}

	public UUID getSkillId() {
		return skillId;
	}

	public LocalDate getDay() {
		return day;
	}

	public int getLevel() {
		return level;
	}

	public Instant getCreatedAt() {
		return createdAt;
	}
}
