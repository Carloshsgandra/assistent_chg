package br.com.chg.assistente.goals;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.OneToMany;
import jakarta.persistence.Table;

import br.com.chg.assistente.shared.domain.OwnedEntity;

@Entity
@Table(name = "goals")
public class Goal extends OwnedEntity {

	@Column(nullable = false, length = 160)
	private String title;

	private String description;

	private String motivation;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 24)
	private GoalCategory category;

	@Column(name = "target_year", nullable = false)
	private int targetYear;

	@Column(name = "target_quarter")
	private Integer targetQuarter;

	private LocalDate deadline;

	@Column(name = "metric_unit", length = 40)
	private String metricUnit;

	@Column(name = "metric_start", precision = 14, scale = 2)
	private BigDecimal metricStart;

	@Column(name = "metric_current", precision = 14, scale = 2)
	private BigDecimal metricCurrent;

	@Column(name = "metric_target", precision = 14, scale = 2)
	private BigDecimal metricTarget;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 16)
	private GoalStatus status;

	@Column(name = "image_id")
	private UUID imageId;

	@OneToMany(mappedBy = "goal", cascade = CascadeType.ALL, orphanRemoval = true)
	private List<Milestone> milestones = new ArrayList<>();

	protected Goal() {
	}

	Goal(UUID userId, GoalRequest request) {
		super(userId);
		apply(request);
	}

	void apply(GoalRequest r) {
		this.title = r.title().trim();
		this.description = blankToNull(r.description());
		this.motivation = blankToNull(r.motivation());
		this.category = r.category();
		this.targetYear = r.targetYear();
		this.targetQuarter = r.targetQuarter();
		this.deadline = r.deadline();
		this.metricUnit = blankToNull(r.metricUnit());
		this.metricStart = r.metricStart();
		this.metricCurrent = r.metricCurrent();
		this.metricTarget = r.metricTarget();
		this.status = r.status() == null ? GoalStatus.ACTIVE : r.status();
	}

	Milestone addMilestone(String title, LocalDate dueDate, Instant now) {
		int next = milestones.stream().mapToInt(Milestone::getPosition).max().orElse(0) + 1;
		Milestone m = new Milestone(this, title, dueDate, next, now);
		milestones.add(m);
		return m;
	}

	Optional<Milestone> milestone(UUID id) {
		return milestones.stream().filter(m -> m.getId().equals(id)).findFirst();
	}

	void removeMilestone(Milestone m) {
		milestones.remove(m);
	}

	void setImageId(UUID imageId) {
		this.imageId = imageId;
	}

	/**
	 * Progresso em %: pela métrica (início → alvo) quando definida; senão pela fração de etapas concluídas;
	 * vazio quando não há como medir.
	 */
	public Optional<Integer> progressPercent() {
		if (metricTarget != null && metricCurrent != null) {
			BigDecimal start = metricStart == null ? BigDecimal.ZERO : metricStart;
			BigDecimal span = metricTarget.subtract(start);
			if (span.signum() == 0) {
				return Optional.of(metricCurrent.compareTo(metricTarget) == 0 ? 100 : 0);
			}
			BigDecimal ratio = metricCurrent.subtract(start).divide(span, 4, RoundingMode.HALF_UP);
			int pct = ratio.multiply(BigDecimal.valueOf(100)).setScale(0, RoundingMode.HALF_UP).intValue();
			return Optional.of(Math.max(0, Math.min(100, pct)));
		}
		if (!milestones.isEmpty()) {
			long done = milestones.stream().filter(Milestone::isDone).count();
			return Optional.of((int) Math.round(done * 100.0 / milestones.size()));
		}
		return Optional.empty();
	}

	public String progressSource() {
		if (metricTarget != null && metricCurrent != null) {
			return "METRIC";
		}
		return milestones.isEmpty() ? "NONE" : "MILESTONES";
	}

	private static String blankToNull(String s) {
		return s == null || s.isBlank() ? null : s.trim();
	}

	public String getTitle() {
		return title;
	}

	public String getDescription() {
		return description;
	}

	public String getMotivation() {
		return motivation;
	}

	public GoalCategory getCategory() {
		return category;
	}

	public int getTargetYear() {
		return targetYear;
	}

	public Integer getTargetQuarter() {
		return targetQuarter;
	}

	public LocalDate getDeadline() {
		return deadline;
	}

	public String getMetricUnit() {
		return metricUnit;
	}

	public BigDecimal getMetricStart() {
		return metricStart;
	}

	public BigDecimal getMetricCurrent() {
		return metricCurrent;
	}

	public BigDecimal getMetricTarget() {
		return metricTarget;
	}

	public GoalStatus getStatus() {
		return status;
	}

	public UUID getImageId() {
		return imageId;
	}

	public List<Milestone> getMilestones() {
		return milestones.stream().sorted(Comparator.comparingInt(Milestone::getPosition)).toList();
	}
}
