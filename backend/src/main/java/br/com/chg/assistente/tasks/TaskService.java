package br.com.chg.assistente.tasks;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import br.com.chg.assistente.goals.GoalService;
import br.com.chg.assistente.shared.web.ApiException;
import br.com.chg.assistente.users.UserService;

@Service
public class TaskService {

	public static final int MAX_DAILY_PRIORITIES = 3;

	/** Ordem de urgência: atrasadas, depois por data de referência, importância e criação. */
	static final Comparator<Task> AGENDA_ORDER = Comparator
		.comparing(Task::referenceDate, Comparator.nullsLast(Comparator.naturalOrder()))
		.thenComparing(Task::isImportant, Comparator.reverseOrder())
		.thenComparing(Task::isUrgent, Comparator.reverseOrder())
		.thenComparing(Task::getCreatedAt, Comparator.nullsLast(Comparator.naturalOrder()));

	private final TaskRepository tasks;
	private final DailyPriorityRepository priorities;
	private final GoalService goals;
	private final UserService users;
	private final Clock clock;

	public TaskService(TaskRepository tasks, DailyPriorityRepository priorities, GoalService goals, UserService users,
			Clock clock) {
		this.tasks = tasks;
		this.priorities = priorities;
		this.goals = goals;
		this.users = users;
		this.clock = clock;
	}

	@Transactional(readOnly = true)
	public List<TaskResponse> list(UUID userId, TaskView view, UUID goalId) {
		LocalDate today = users.today(userId);
		List<Task> result;
		if (goalId != null) {
			result = tasks.findByUserIdAndGoalIdOrderByCreatedAtAsc(userId, goalId);
		}
		else if (view == TaskView.DONE) {
			result = tasks.findByUserIdAndStatusOrderByCompletedAtDesc(userId, TaskStatus.DONE, PageRequest.of(0, 200));
		}
		else {
			result = tasks.findByUserIdAndStatus(userId, TaskStatus.OPEN)
				.stream()
				.filter(t -> matches(t, view == null ? TaskView.OPEN : view, today))
				.sorted(AGENDA_ORDER)
				.toList();
		}
		return result.stream().map(t -> TaskResponse.of(t, today)).toList();
	}

	static boolean matches(Task t, TaskView view, LocalDate today) {
		LocalDate ref = t.referenceDate();
		return switch (view) {
			case TODAY -> (t.getPlannedDate() != null && !t.getPlannedDate().isAfter(today))
					|| (t.getDueDate() != null && !t.getDueDate().isAfter(today));
			case UPCOMING -> ref != null && ref.isAfter(today) && !(t.getDueDate() != null && !t.getDueDate().isAfter(today));
			case OVERDUE -> t.getDueDate() != null && t.getDueDate().isBefore(today);
			case NO_DATE -> t.getDueDate() == null && t.getPlannedDate() == null;
			case OPEN, DONE -> true;
		};
	}

	@Transactional(readOnly = true)
	public TaskResponse get(UUID userId, UUID taskId) {
		return TaskResponse.of(require(userId, taskId), users.today(userId));
	}

	/** Para outros módulos (ex.: blocos de tempo na agenda) validarem um vínculo. */
	@Transactional(readOnly = true)
	public void requireExists(UUID userId, UUID taskId) {
		require(userId, taskId);
	}

	@Transactional
	public TaskResponse create(UUID userId, TaskRequest request) {
		validate(userId, request);
		Task task = tasks.save(new Task(userId, request));
		return TaskResponse.of(task, users.today(userId));
	}

	@Transactional
	public TaskResponse update(UUID userId, UUID taskId, TaskRequest request) {
		validate(userId, request);
		Task task = require(userId, taskId);
		task.apply(request);
		tasks.flush();
		return TaskResponse.of(task, users.today(userId));
	}

	@Transactional
	public void delete(UUID userId, UUID taskId) {
		tasks.delete(require(userId, taskId));
	}

	public record CompletionResult(TaskResponse task, TaskResponse next) {
	}

	@Transactional
	public CompletionResult complete(UUID userId, UUID taskId) {
		Task task = require(userId, taskId);
		if (!task.isOpen()) {
			throw ApiException.conflict("TASK_NOT_OPEN", "A tarefa já não está em aberto.");
		}
		Task next = task.complete(Instant.now(clock));
		if (next != null) {
			tasks.save(next);
		}
		tasks.flush();
		LocalDate today = users.today(userId);
		return new CompletionResult(TaskResponse.of(task, today), next == null ? null : TaskResponse.of(next, today));
	}

	@Transactional
	public TaskResponse reopen(UUID userId, UUID taskId) {
		Task task = require(userId, taskId);
		task.reopen();
		tasks.flush();
		return TaskResponse.of(task, users.today(userId));
	}

	@Transactional(readOnly = true)
	public List<TaskResponse> priorities(UUID userId, LocalDate day) {
		LocalDate today = users.today(userId);
		LocalDate date = day == null ? today : day;
		List<DailyPriority> entries = priorities.findDay(userId, date);
		Map<UUID, Task> byId = tasks.findByUserIdAndIdIn(userId, entries.stream().map(DailyPriority::taskId).toList())
			.stream()
			.collect(Collectors.toMap(Task::getId, Function.identity()));
		List<TaskResponse> result = new ArrayList<>();
		for (DailyPriority p : entries) {
			Task t = byId.get(p.taskId());
			if (t != null) {
				result.add(TaskResponse.of(t, today));
			}
		}
		return result;
	}

	/** Substitui as prioridades do dia. Limite de três: foco exige escolha. */
	@Transactional
	public List<TaskResponse> setPriorities(UUID userId, LocalDate day, List<UUID> taskIds) {
		LocalDate date = day == null ? users.today(userId) : day;
		List<UUID> ids = new ArrayList<>(new LinkedHashSet<>(taskIds == null ? List.of() : taskIds));
		if (ids.size() > MAX_DAILY_PRIORITIES) {
			throw ApiException.badRequest("TOO_MANY_PRIORITIES",
					"Escolha no máximo três prioridades. Se tudo é prioridade, nada é.");
		}
		List<Task> found = tasks.findByUserIdAndIdIn(userId, ids);
		if (found.size() != ids.size()) {
			throw ApiException.badRequest("TASK_NOT_FOUND", "Tarefa não encontrada.");
		}
		// Tarefa já concluída pode continuar na lista do dia (foi prioridade e foi feita); nova entrada só se aberta.
		java.util.Set<UUID> current = priorities.findDay(userId, date).stream().map(DailyPriority::taskId)
			.collect(Collectors.toSet());
		if (found.stream().anyMatch(t -> !t.isOpen() && !current.contains(t.getId()))) {
			throw ApiException.badRequest("TASK_NOT_OPEN", "Só tarefas em aberto podem ser prioridade.");
		}
		priorities.deleteDay(userId, date);
		for (int i = 0; i < ids.size(); i++) {
			priorities.save(new DailyPriority(userId, date, i + 1, ids.get(i)));
		}
		priorities.flush();
		return priorities(userId, date);
	}

	/** Tarefas em aberto (para o painel e análises). */
	@Transactional(readOnly = true)
	public List<Task> openTasks(UUID userId) {
		return tasks.findByUserIdAndStatus(userId, TaskStatus.OPEN).stream().sorted(AGENDA_ORDER).toList();
	}

	@Transactional(readOnly = true)
	public long completedSince(UUID userId, Instant since) {
		return tasks.countByUserIdAndStatusAndCompletedAtGreaterThanEqual(userId, TaskStatus.DONE, since);
	}

	@Transactional(readOnly = true)
	public List<TaskResponse> all(UUID userId) {
		LocalDate today = users.today(userId);
		return tasks.findByUserId(userId).stream().map(t -> TaskResponse.of(t, today)).toList();
	}

	private void validate(UUID userId, TaskRequest r) {
		if (r.recurrence() != null && r.recurrence() != Recurrence.NONE && r.dueDate() == null
				&& r.plannedDate() == null) {
			throw ApiException.badRequest("RECURRENCE_NEEDS_DATE",
					"Tarefas recorrentes precisam de uma data (prazo ou planejada).");
		}
		if (r.goalId() != null) {
			goals.requireExists(userId, r.goalId());
		}
	}

	private Task require(UUID userId, UUID taskId) {
		return tasks.findByIdAndUserId(taskId, userId)
			.orElseThrow(() -> ApiException.notFound("TASK_NOT_FOUND", "Tarefa não encontrada."));
	}

}
