package br.com.chg.assistente.assistant;

import java.time.LocalDate;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import br.com.chg.assistente.assistant.AssistantDtos.ActionKind;
import br.com.chg.assistente.assistant.AssistantDtos.ActionResponse;
import br.com.chg.assistente.assistant.AssistantDtos.ActionStatus;
import br.com.chg.assistente.assistant.AssistantDtos.MemoryCategory;
import br.com.chg.assistente.assistant.AssistantDtos.MemoryRequest;
import br.com.chg.assistente.assistant.AssistantDtos.MemorySource;
import br.com.chg.assistente.shared.domain.LifeArea;
import br.com.chg.assistente.shared.web.ApiException;
import br.com.chg.assistente.tasks.TaskRequest;
import br.com.chg.assistente.tasks.TaskResponse;
import br.com.chg.assistente.tasks.TaskService;
import br.com.chg.assistente.tasks.TaskStatus;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validator;
import tools.jackson.databind.json.JsonMapper;

/**
 * Ações que o assistente pode propor. A proposta é validada na hora (para o modelo corrigir erros), fica
 * PENDING e só é executada quando o usuário confirma — com as mesmas regras da tela correspondente.
 */
@Service
public class ActionService {

	record CreateTask(String title, String notes, LocalDate dueDate, LocalDate plannedDate, Integer estimateMinutes,
			boolean important, boolean urgent, LifeArea area, UUID goalId) {

		TaskRequest toRequest() {
			return new TaskRequest(title, notes, important, urgent, area, dueDate, plannedDate, estimateMinutes, null,
					goalId);
		}
	}

	record PlanTask(UUID taskId, LocalDate plannedDate) {
	}

	record SaveMemory(MemoryCategory category, String content) {
	}

	private final AssistantActionRepository actions;
	private final TaskService tasks;
	private final MemoryService memories;
	private final Validator validator;
	private final JsonMapper json;

	ActionService(AssistantActionRepository actions, TaskService tasks, MemoryService memories, Validator validator,
			JsonMapper json) {
		this.actions = actions;
		this.tasks = tasks;
		this.memories = memories;
		this.validator = validator;
		this.json = json;
	}

	@Transactional
	public ActionResponse proposeTask(UUID userId, UUID conversationId, CreateTask payload) {
		validate(payload.toRequest());
		String when = payload.plannedDate() != null ? " para " + payload.plannedDate()
				: payload.dueDate() != null ? " com prazo " + payload.dueDate() : "";
		return save(userId, conversationId, ActionKind.CREATE_TASK, "Criar tarefa \"" + payload.title() + "\"" + when,
				payload);
	}

	@Transactional
	public ActionResponse proposePlan(UUID userId, UUID conversationId, PlanTask payload) {
		if (payload.taskId() == null || payload.plannedDate() == null) {
			throw ApiException.badRequest("INVALID_ACTION", "Informe a tarefa e a data planejada.");
		}
		TaskResponse task = tasks.get(userId, payload.taskId());
		if (task.status() != TaskStatus.OPEN) {
			throw ApiException.badRequest("TASK_NOT_OPEN", "Só tarefas abertas podem ser planejadas.");
		}
		return save(userId, conversationId, ActionKind.PLAN_TASK,
				"Planejar \"" + task.title() + "\" para " + payload.plannedDate(), payload);
	}

	@Transactional
	public ActionResponse proposeMemory(UUID userId, UUID conversationId, SaveMemory payload) {
		validate(new MemoryRequest(payload.category(), payload.content()));
		return save(userId, conversationId, ActionKind.SAVE_MEMORY, "Lembrar: " + payload.content().strip(), payload);
	}

	@Transactional(readOnly = true)
	public List<ActionResponse> list(UUID userId, ActionStatus status) {
		Set<ActionStatus> filter = status == null ? EnumSet.allOf(ActionStatus.class) : EnumSet.of(status);
		return actions.findByUserIdAndStatusInOrderByCreatedAtDesc(userId, filter)
			.stream()
			.map(AssistantAction::toResponse)
			.toList();
	}

	@Transactional(readOnly = true)
	List<ActionResponse> forConversation(UUID userId, UUID conversationId) {
		return actions.findByConversationIdAndUserIdOrderByCreatedAtAsc(conversationId, userId)
			.stream()
			.map(AssistantAction::toResponse)
			.toList();
	}

	/**
	 * Executa a ação confirmada. Erros de regra (ex.: tarefa já concluída) marcam a ação como FAILED com o motivo,
	 * sem desfazer o registro da decisão do usuário.
	 */
	@Transactional(noRollbackFor = ApiException.class)
	public ActionResponse confirm(UUID userId, UUID id) {
		AssistantAction action = requirePending(userId, id);
		try {
			String result = switch (action.getKind()) {
				case CREATE_TASK -> {
					CreateTask p = json.readValue(action.getPayload(), CreateTask.class);
					TaskRequest request = p.toRequest();
					validate(request);
					TaskResponse t = tasks.create(userId, request);
					yield "Tarefa criada: " + t.title();
				}
				case PLAN_TASK -> {
					PlanTask p = json.readValue(action.getPayload(), PlanTask.class);
					TaskResponse t = tasks.get(userId, p.taskId());
					if (t.status() != TaskStatus.OPEN) {
						throw ApiException.badRequest("TASK_NOT_OPEN", "A tarefa não está mais aberta.");
					}
					tasks.update(userId, t.id(),
							new TaskRequest(t.title(), t.notes(), t.important(), t.urgent(), t.area(), t.dueDate(),
									p.plannedDate(), t.estimateMinutes(), t.recurrence(), t.goalId()));
					yield "Tarefa planejada para " + p.plannedDate();
				}
				case SAVE_MEMORY -> {
					SaveMemory p = json.readValue(action.getPayload(), SaveMemory.class);
					memories.create(userId, new MemoryRequest(p.category(), p.content()), MemorySource.ASSISTANT);
					yield "Memória salva";
				}
			};
			action.resolve(ActionStatus.CONFIRMED, result);
		}
		catch (ApiException ex) {
			action.resolve(ActionStatus.FAILED, ex.getMessage());
		}
		return action.toResponse();
	}

	@Transactional
	public ActionResponse reject(UUID userId, UUID id) {
		AssistantAction action = requirePending(userId, id);
		action.resolve(ActionStatus.REJECTED, null);
		return action.toResponse();
	}

	private ActionResponse save(UUID userId, UUID conversationId, ActionKind kind, String summary, Object payload) {
		return actions.save(new AssistantAction(userId, conversationId, kind, summary, json.writeValueAsString(payload)))
			.toResponse();
	}

	private AssistantAction requirePending(UUID userId, UUID id) {
		AssistantAction a = actions.findByIdAndUserId(id, userId)
			.orElseThrow(() -> ApiException.notFound("ACTION_NOT_FOUND", "Ação não encontrada."));
		if (a.getStatus() != ActionStatus.PENDING) {
			throw ApiException.conflict("ACTION_RESOLVED", "Esta ação já foi resolvida.");
		}
		return a;
	}

	private void validate(Object request) {
		Set<ConstraintViolation<Object>> violations = validator.validate(request);
		if (!violations.isEmpty()) {
			throw ApiException.badRequest("INVALID_ACTION",
					violations.stream().map(ConstraintViolation::getMessage).sorted().collect(Collectors.joining(" ")));
		}
	}
}
