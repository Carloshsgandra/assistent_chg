package br.com.chg.assistente.goals;

import java.time.Clock;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import br.com.chg.assistente.images.ImageService;
import br.com.chg.assistente.shared.web.ApiException;

@Service
public class GoalService {

	private final GoalRepository goals;
	private final GoalTaskStats taskStats;
	private final ImageService images;
	private final Clock clock;

	public GoalService(GoalRepository goals, GoalTaskStats taskStats, ImageService images, Clock clock) {
		this.goals = goals;
		this.taskStats = taskStats;
		this.images = images;
		this.clock = clock;
	}

	@Transactional(readOnly = true)
	public List<GoalResponse> list(UUID userId, Integer year, GoalStatus status) {
		List<Goal> all = goals.findByUserIdOrderByTargetYearAscCreatedAtAsc(userId)
			.stream()
			.filter(g -> year == null || g.getTargetYear() == year)
			.filter(g -> status == null || g.getStatus() == status)
			.toList();
		Map<UUID, GoalTaskStats.Counts> counts = taskStats.countByGoal(userId, all.stream().map(Goal::getId).toList());
		return all.stream()
			.sorted(Comparator.comparing(Goal::getCategory).thenComparing(Goal::getCreatedAt))
			.map(g -> GoalResponse.of(g, counts.getOrDefault(g.getId(), GoalTaskStats.Counts.NONE)))
			.toList();
	}

	@Transactional(readOnly = true)
	public GoalResponse get(UUID userId, UUID goalId) {
		return toResponse(userId, require(userId, goalId));
	}

	/** Usado por outros módulos para validar um vínculo com objetivo. */
	@Transactional(readOnly = true)
	public void requireExists(UUID userId, UUID goalId) {
		if (!goals.existsByIdAndUserId(goalId, userId)) {
			throw ApiException.badRequest("GOAL_NOT_FOUND", "Objetivo vinculado não encontrado.");
		}
	}

	@Transactional
	public GoalResponse create(UUID userId, GoalRequest request) {
		validate(request);
		Goal goal = goals.save(new Goal(userId, request));
		return toResponse(userId, goal);
	}

	@Transactional
	public GoalResponse update(UUID userId, UUID goalId, GoalRequest request) {
		validate(request);
		Goal goal = require(userId, goalId);
		goal.apply(request);
		return toResponse(userId, goal);
	}

	@Transactional
	public void delete(UUID userId, UUID goalId) {
		Goal goal = require(userId, goalId);
		UUID imageId = goal.getImageId();
		goals.delete(goal);
		goals.flush();
		if (imageId != null) {
			images.delete(userId, imageId);
		}
	}

	@Transactional
	public GoalResponse addMilestone(UUID userId, UUID goalId, MilestoneRequest request) {
		Goal goal = require(userId, goalId);
		if (goal.getMilestones().size() >= 50) {
			throw ApiException.badRequest("TOO_MANY_MILESTONES", "Máximo de 50 etapas por objetivo.");
		}
		Milestone m = goal.addMilestone(request.title().trim(), request.dueDate(), now());
		m.update(request.title().trim(), request.dueDate(), request.done(), now());
		goals.flush();
		return toResponse(userId, goal);
	}

	@Transactional
	public GoalResponse updateMilestone(UUID userId, UUID goalId, UUID milestoneId, MilestoneRequest request) {
		Goal goal = require(userId, goalId);
		Milestone m = goal.milestone(milestoneId)
			.orElseThrow(() -> ApiException.notFound("MILESTONE_NOT_FOUND", "Etapa não encontrada."));
		m.update(request.title().trim(), request.dueDate(), request.done(), now());
		goals.flush();
		return toResponse(userId, goal);
	}

	@Transactional
	public GoalResponse deleteMilestone(UUID userId, UUID goalId, UUID milestoneId) {
		Goal goal = require(userId, goalId);
		goal.milestone(milestoneId).ifPresent(goal::removeMilestone);
		goals.flush();
		return toResponse(userId, goal);
	}

	@Transactional
	public GoalResponse setImage(UUID userId, UUID goalId, MultipartFile file) {
		Goal goal = require(userId, goalId);
		UUID previous = goal.getImageId();
		goal.setImageId(images.store(userId, file).getId());
		goals.flush();
		if (previous != null) {
			images.delete(userId, previous);
		}
		return toResponse(userId, goal);
	}

	@Transactional
	public GoalResponse removeImage(UUID userId, UUID goalId) {
		Goal goal = require(userId, goalId);
		UUID previous = goal.getImageId();
		goal.setImageId(null);
		goals.flush();
		if (previous != null) {
			images.delete(userId, previous);
		}
		return toResponse(userId, goal);
	}

	private void validate(GoalRequest r) {
		boolean anyMetric = r.metricTarget() != null || r.metricCurrent() != null || r.metricStart() != null;
		if (anyMetric && r.metricTarget() == null) {
			throw ApiException.badRequest("METRIC_TARGET_REQUIRED", "Para medir o objetivo, informe o valor-alvo.");
		}
		if (r.deadline() != null && r.deadline().getYear() > r.targetYear()) {
			throw ApiException.badRequest("DEADLINE_AFTER_YEAR", "O prazo não pode ser depois do ano do objetivo.");
		}
	}

	private Goal require(UUID userId, UUID goalId) {
		return goals.findByIdAndUserId(goalId, userId)
			.orElseThrow(() -> ApiException.notFound("GOAL_NOT_FOUND", "Objetivo não encontrado."));
	}

	private GoalResponse toResponse(UUID userId, Goal goal) {
		GoalTaskStats.Counts counts = taskStats.countByGoal(userId, List.of(goal.getId()))
			.getOrDefault(goal.getId(), GoalTaskStats.Counts.NONE);
		return GoalResponse.of(goal, counts);
	}

	private Instant now() {
		return Instant.now(clock);
	}
}
