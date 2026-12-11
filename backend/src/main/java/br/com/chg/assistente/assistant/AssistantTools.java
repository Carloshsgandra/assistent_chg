package br.com.chg.assistente.assistant;

import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.BiFunction;

import org.springframework.stereotype.Component;

import br.com.chg.assistente.assistant.ActionService.CreateTask;
import br.com.chg.assistente.assistant.ActionService.PlanTask;
import br.com.chg.assistente.assistant.ActionService.SaveMemory;
import br.com.chg.assistente.assistant.AiProvider.ToolCall;
import br.com.chg.assistente.assistant.AiProvider.ToolSpec;
import br.com.chg.assistente.assistant.AssistantDtos.ActionResponse;
import br.com.chg.assistente.assistant.AssistantDtos.MemoryCategory;
import br.com.chg.assistente.career.CareerService;
import br.com.chg.assistente.dashboard.DashboardService;
import br.com.chg.assistente.decisions.DecisionDtos;
import br.com.chg.assistente.decisions.DecisionService;
import br.com.chg.assistente.finance.FinanceSummaryService;
import br.com.chg.assistente.goals.GoalService;
import br.com.chg.assistente.goals.GoalStatus;
import br.com.chg.assistente.habits.HabitService;
import br.com.chg.assistente.health.HealthService;
import br.com.chg.assistente.journal.JournalService;
import br.com.chg.assistente.planning.EventService;
import br.com.chg.assistente.reviews.ReviewDtos.Period;
import br.com.chg.assistente.reports.ReportService;
import br.com.chg.assistente.reviews.ReviewService;
import br.com.chg.assistente.shared.domain.LifeArea;
import br.com.chg.assistente.shared.web.ApiException;
import br.com.chg.assistente.studies.StudyOverviewService;
import br.com.chg.assistente.tasks.TaskResponse;
import br.com.chg.assistente.tasks.TaskService;
import br.com.chg.assistente.tasks.TaskView;
import br.com.chg.assistente.users.UserService;
import tools.jackson.databind.json.JsonMapper;

/**
 * Ferramentas internas do assistente. Cada uma chama um serviço do módulo dono dos dados, sempre com o id do
 * usuário autenticado — o modelo nunca escolhe o usuário, nunca acessa o banco e nunca gera SQL. As de escrita
 * só registram propostas que o usuário confirma depois.
 */
@Component
class AssistantTools {

	/** Limite do texto devolvido ao modelo por chamada (controle de custo e de exposição). */
	static final int MAX_RESULT_CHARS = 30_000;
	static final int MAX_AGENDA_DAYS = 31;

	record Context(UUID userId, UUID conversationId, List<ActionResponse> proposed) {
	}

	private record Tool(ToolSpec spec, BiFunction<Context, Map<String, Object>, Object> run) {
	}

	private final Map<String, Tool> tools = new LinkedHashMap<>();
	private final JsonMapper json;

	AssistantTools(JsonMapper json, UserService users, DashboardService dashboard, TaskService tasks,
			EventService events, FinanceSummaryService finance, StudyOverviewService studies, CareerService career,
			HealthService health, JournalService journal, GoalService goals, HabitService habits,
			DecisionService decisions, ReviewService reviews, ReportService reports, MemoryService memories,
			ActionService actions) {
		this.json = json;

		read("get_today", "Visão de hoje: compromissos, prioridades, tarefas do dia e atrasadas, hábitos, objetivos, carga do dia e alertas.",
				Map.of(), List.of(), (c, in) -> dashboard.today(c.userId()));
		read("list_tasks", "Lista tarefas por visão. TODAY: hoje/atrasadas planejadas; UPCOMING: futuras; OVERDUE: prazo vencido; NO_DATE: sem data; OPEN: todas abertas; DONE: concluídas.",
				Map.of("view", enumProp("Visão", TaskView.values())), List.of("view"),
				(c, in) -> tasks.list(c.userId(), TaskView.valueOf(str(in, "view", true)), null)
					.stream().limit(60).map(AssistantTools::compact).toList());
		read("get_agenda", "Compromissos (agenda) e tarefas planejadas ou com prazo entre duas datas (máx. 31 dias). Use para planejar a semana.",
				Map.of("from", dateProp("Data inicial"), "to", dateProp("Data final")), List.of("from", "to"),
				(c, in) -> {
					LocalDate from = date(in, "from", true);
					LocalDate to = date(in, "to", true);
					if (to.isBefore(from) || ChronoUnit.DAYS.between(from, to) > MAX_AGENDA_DAYS) {
						throw ApiException.badRequest("INVALID_RANGE", "Intervalo inválido (máximo 31 dias).");
					}
					List<Map<String, Object>> taskList = tasks.list(c.userId(), TaskView.OPEN, null).stream()
						.filter(t -> inRange(t.plannedDate(), from, to) || inRange(t.dueDate(), from, to))
						.map(AssistantTools::compact).toList();
					return Map.of("events", events.occurrences(c.userId(), from, to), "tasks", taskList);
				});
		read("get_finance_month", "Resumo financeiro do mês: receitas e despesas (total, realizado, pendente), saldo realizado e projetado, gastos por categoria e limites, contas a vencer, caixinhas e dívidas.",
				Map.of("month", Map.of("type", "string", "description", "Mês no formato AAAA-MM. Omita para o mês atual.")),
				List.of(), (c, in) -> {
					String m = str(in, "month", false);
					try {
						return finance.summary(c.userId(), m == null ? null : YearMonth.parse(m));
					}
					catch (DateTimeParseException ex) {
						throw ApiException.badRequest("INVALID_MONTH", "Mês inválido, use AAAA-MM.");
					}
				});
		read("get_studies", "Estudos: minutos na semana e meta, disciplinas, avaliações próximas, revisões pendentes, evolução semanal e lacunas.",
				Map.of(), List.of(), (c, in) -> studies.overview(c.userId()));
		read("get_career", "Carreira: competências e maiores lacunas, projetos, certificações, salário atual e alvo.",
				Map.of(), List.of(), (c, in) -> career.overview(c.userId()));
		read("get_health", "Saúde: treinos da semana, média de sono de 7 dias, evolução semanal e registros recentes.",
				Map.of(), List.of(), (c, in) -> health.overview(c.userId()));
		read("get_journal", "Diário: entradas (texto, humor e energia 1-5) entre duas datas (padrão: últimos 30 dias) e médias. Conteúdo pessoal: use só o necessário para responder.",
				Map.of("from", dateProp("Data inicial"), "to", dateProp("Data final")), List.of(),
				(c, in) -> {
					LocalDate to = date(in, "to", false);
					LocalDate from = date(in, "from", false);
					to = to == null ? users.today(c.userId()) : to;
					from = from == null ? to.minusDays(30) : from;
					if (to.isBefore(from) || ChronoUnit.DAYS.between(from, to) > 120) {
						throw ApiException.badRequest("INVALID_RANGE", "Intervalo inválido (máximo 120 dias).");
					}
					return Map.of("entries", journal.list(c.userId(), from, to, null, null), "insights",
							journal.insights(c.userId()));
				});
		read("list_goals", "Objetivos com progresso, prazo, etapas e se têm plano.",
				Map.of("status", enumProp("Situação (omita para todas)", GoalStatus.values())), List.of(),
				(c, in) -> {
					String s = str(in, "status", false);
					return goals.list(c.userId(), null, s == null ? null : GoalStatus.valueOf(s));
				});
		read("list_habits", "Hábitos ativos com dias programados, marcações das últimas 4 semanas, sequência e consistência.",
				Map.of(), List.of(), (c, in) -> {
					LocalDate today = users.today(c.userId());
					return habits.list(c.userId(), today.minusDays(27), today, false);
				});
		read("list_decisions", "Decisões registradas: contexto, alternativas, escolha, justificativa, o que aconteceu (fatos) e lições (interpretação).",
				Map.of("status", enumProp("Situação (omita para todas)", DecisionDtos.Status.values())), List.of(),
				(c, in) -> {
					String s = str(in, "status", false);
					return decisions.list(c.userId(), s == null ? null : DecisionDtos.Status.valueOf(s));
				});
		read("get_review", "Revisão semanal (segunda a domingo) ou mensal com números do período e do anterior: tarefas, hábitos, agenda, dinheiro, estudos, saúde, humor, decisões, objetivos.",
				Map.of("period", enumProp("Período", Period.values()), "date", dateProp("Qualquer dia do período (padrão: hoje)")),
				List.of("period"),
				(c, in) -> reviews.review(c.userId(), Period.valueOf(str(in, "period", true)), date(in, "date", false)));
		read("get_trends", "Séries semanais (segunda a domingo) das últimas N semanas: tarefas concluídas, minutos de estudo, treinos, sono médio, humor/energia médios, pago e recebido.",
				Map.of("weeks", Map.of("type", "integer", "description", "Semanas, de 4 a 26 (padrão 12)")), List.of(),
				(c, in) -> reports.trends(c.userId(), orDefault(integer(in, "weeks"), 12)));
		read("get_patterns", "Associações observadas nos registros (humor/energia × sono e treino; tarefas × sono e treino), com tamanho de amostra. São correlações, não causas.",
				Map.of("days", Map.of("type", "integer", "description", "Dias analisados, de 30 a 365 (padrão 90)")), List.of(),
				(c, in) -> reports.patterns(c.userId(), orDefault(integer(in, "days"), 90)));
		read("list_memories", "O que o usuário pediu para o assistente lembrar (preferências, fatos, rotina, contexto).",
				Map.of(), List.of(), (c, in) -> memories.list(c.userId()));

		write("propose_task", "PROPÕE criar uma tarefa. Não cria: o usuário confirma no app. Use só quando o usuário pedir ou aceitar.",
				Map.of("title", Map.of("type", "string", "description", "Título curto (máx. 200)"),
						"notes", Map.of("type", "string", "description", "Detalhes (opcional)"),
						"dueDate", dateProp("Prazo (opcional)"),
						"plannedDate", dateProp("Dia planejado para fazer (opcional)"),
						"estimateMinutes", Map.of("type", "integer", "description", "Estimativa em minutos (1-1440, opcional)"),
						"important", Map.of("type", "boolean"), "urgent", Map.of("type", "boolean"),
						"area", enumProp("Área da vida (opcional)", LifeArea.values())),
				List.of("title"), (c, in) -> {
					String area = str(in, "area", false);
					return actions.proposeTask(c.userId(), c.conversationId(),
							new CreateTask(str(in, "title", true), str(in, "notes", false), date(in, "dueDate", false),
									date(in, "plannedDate", false), integer(in, "estimateMinutes"), bool(in, "important"),
									bool(in, "urgent"), area == null ? null : LifeArea.valueOf(area), null));
				});
		write("propose_plan_task", "PROPÕE definir o dia planejado de uma tarefa aberta existente (id vindo de list_tasks ou get_agenda). O usuário confirma no app.",
				Map.of("taskId", Map.of("type", "string", "description", "Id da tarefa"), "plannedDate", dateProp("Dia planejado")),
				List.of("taskId", "plannedDate"), (c, in) -> {
					UUID taskId;
					try {
						taskId = UUID.fromString(str(in, "taskId", true));
					}
					catch (IllegalArgumentException ex) {
						throw ApiException.badRequest("INVALID_ID", "Id de tarefa inválido.");
					}
					return actions.proposePlan(c.userId(), c.conversationId(), new PlanTask(taskId, date(in, "plannedDate", true)));
				});
		write("propose_memory", "PROPÕE guardar um fato curto sobre o usuário para conversas futuras. Só quando ele pedir para lembrar ou confirmar. Nunca senhas, documentos ou dados bancários.",
				Map.of("category", enumProp("Categoria", MemoryCategory.values()),
						"content", Map.of("type", "string", "description", "Fato em uma frase (máx. 500)")),
				List.of("category", "content"),
				(c, in) -> actions.proposeMemory(c.userId(), c.conversationId(),
						new SaveMemory(MemoryCategory.valueOf(str(in, "category", true)), str(in, "content", true))));
	}

	List<ToolSpec> specs() {
		return tools.values().stream().map(Tool::spec).toList();
	}

	/** Executa a ferramenta e devolve o texto para o modelo. Erros viram resultado de erro, nunca exceção. */
	AiProvider.ToolResult execute(Context ctx, ToolCall call) {
		Tool tool = tools.get(call.name());
		if (tool == null) {
			return new AiProvider.ToolResult(call.id(), "Ferramenta desconhecida: " + call.name(), true);
		}
		if (call.input() == null) {
			return new AiProvider.ToolResult(call.id(), "Entrada inválida (JSON malformado).", true);
		}
		try {
			Object result = tool.run().apply(ctx, call.input());
			if (result instanceof ActionResponse action) {
				ctx.proposed().add(action);
				return new AiProvider.ToolResult(call.id(), "Proposta registrada (id " + action.id()
						+ "): \"" + action.summary() + "\". Ainda NÃO foi executada: o usuário precisa confirmar no app.", false);
			}
			String text = json.writeValueAsString(result);
			if (text.length() > MAX_RESULT_CHARS) {
				text = text.substring(0, MAX_RESULT_CHARS) + "... [resultado truncado]";
			}
			return new AiProvider.ToolResult(call.id(), text, false);
		}
		catch (ApiException ex) {
			return new AiProvider.ToolResult(call.id(), "Erro: " + ex.getMessage(), true);
		}
		catch (IllegalArgumentException | ClassCastException ex) {
			return new AiProvider.ToolResult(call.id(), "Erro: parâmetro com valor inválido.", true);
		}
	}

	private void read(String name, String description, Map<String, Object> props, List<String> required,
			BiFunction<Context, Map<String, Object>, Object> run) {
		tools.put(name, new Tool(new ToolSpec(name, description, schema(props, required)), run));
	}

	private void write(String name, String description, Map<String, Object> props, List<String> required,
			BiFunction<Context, Map<String, Object>, Object> run) {
		read(name, description, props, required, run);
	}

	private static Map<String, Object> schema(Map<String, Object> props, List<String> required) {
		Map<String, Object> s = new LinkedHashMap<>();
		s.put("type", "object");
		s.put("properties", props);
		s.put("required", required);
		return s;
	}

	private static Map<String, Object> dateProp(String description) {
		return Map.of("type", "string", "description", description + " (AAAA-MM-DD)");
	}

	private static Map<String, Object> enumProp(String description, Enum<?>[] values) {
		return Map.of("type", "string", "description", description,
				"enum", java.util.Arrays.stream(values).map(Enum::name).toList());
	}

	static Map<String, Object> compact(TaskResponse t) {
		Map<String, Object> m = new LinkedHashMap<>();
		m.put("id", t.id());
		m.put("title", t.title());
		m.put("status", t.status());
		m.put("quadrant", t.quadrant());
		if (t.area() != null) {
			m.put("area", t.area());
		}
		if (t.dueDate() != null) {
			m.put("dueDate", t.dueDate());
		}
		if (t.plannedDate() != null) {
			m.put("plannedDate", t.plannedDate());
		}
		if (t.estimateMinutes() != null) {
			m.put("estimateMinutes", t.estimateMinutes());
		}
		if (t.overdue()) {
			m.put("overdue", true);
		}
		if (t.goalId() != null) {
			m.put("goalId", t.goalId());
		}
		return m;
	}

	private static boolean inRange(LocalDate d, LocalDate from, LocalDate to) {
		return d != null && !d.isBefore(from) && !d.isAfter(to);
	}

	static String str(Map<String, Object> in, String key, boolean required) {
		Object v = in.get(key);
		if (v == null || v.toString().isBlank()) {
			if (required) {
				throw ApiException.badRequest("MISSING_PARAM", "Parâmetro obrigatório ausente: " + key);
			}
			return null;
		}
		return v.toString().strip();
	}

	static LocalDate date(Map<String, Object> in, String key, boolean required) {
		String s = str(in, key, required);
		try {
			return s == null ? null : LocalDate.parse(s);
		}
		catch (DateTimeParseException ex) {
			throw ApiException.badRequest("INVALID_DATE", "Data inválida em " + key + ", use AAAA-MM-DD.");
		}
	}

	private static int orDefault(Integer value, int fallback) {
		return value == null ? fallback : value;
	}

	static Integer integer(Map<String, Object> in, String key) {
		Object v = in.get(key);
		if (v == null) {
			return null;
		}
		if (v instanceof Number n) {
			return n.intValue();
		}
		try {
			return Integer.valueOf(v.toString().strip());
		}
		catch (NumberFormatException ex) {
			throw ApiException.badRequest("INVALID_NUMBER", "Número inválido em " + key + ".");
		}
	}

	static boolean bool(Map<String, Object> in, String key) {
		Object v = in.get(key);
		return v instanceof Boolean b ? b : v != null && Boolean.parseBoolean(v.toString());
	}
}
