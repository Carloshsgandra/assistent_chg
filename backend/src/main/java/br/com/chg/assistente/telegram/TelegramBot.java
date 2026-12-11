package br.com.chg.assistente.telegram;

import java.math.BigDecimal;
import java.text.NumberFormat;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.format.TextStyle;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Stream;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

import br.com.chg.assistente.assistant.ActionService;
import br.com.chg.assistente.assistant.AssistantDtos.ActionResponse;
import br.com.chg.assistente.assistant.AssistantDtos.ChatRequest;
import br.com.chg.assistente.assistant.AssistantDtos.ChatResponse;
import br.com.chg.assistente.assistant.AssistantService;
import br.com.chg.assistente.dashboard.DashboardResponse;
import br.com.chg.assistente.dashboard.DashboardService;
import br.com.chg.assistente.reviews.ReviewDtos.Period;
import br.com.chg.assistente.reviews.ReviewDtos.Review;
import br.com.chg.assistente.reviews.ReviewService;
import br.com.chg.assistente.shared.web.ApiException;
import br.com.chg.assistente.tasks.TaskRequest;
import br.com.chg.assistente.tasks.TaskResponse;
import br.com.chg.assistente.tasks.TaskService;
import br.com.chg.assistente.tasks.TaskView;
import br.com.chg.assistente.telegram.TelegramClient.Button;
import br.com.chg.assistente.telegram.TelegramClient.Callback;
import br.com.chg.assistente.telegram.TelegramClient.Message;
import br.com.chg.assistente.telegram.TelegramClient.Update;
import br.com.chg.assistente.users.UserService;

/**
 * Interpreta mensagens e botões vindos do Telegram. Só chats privados vinculados acessam dados; tudo passa pelos
 * mesmos serviços do Web App com o id do dono do vínculo. O texto das mensagens nunca é logado.
 */
@Component
class TelegramBot {

	private static final Logger log = LoggerFactory.getLogger(TelegramBot.class);
	static final int MAX_TEXT = 4000;
	private static final int MAX_PAIRING_FAILURES = 5;
	private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("dd/MM");

	static final String HELP = """
			Comandos:
			/hoje — resumo do dia
			/tarefas — tarefas de hoje e atrasadas (com botão para concluir)
			/nova <texto> — cria uma tarefa sem data
			/semana — revisão da semana
			/notificacoes — liga/desliga o resumo diário (/notificacoes 7 muda o horário)
			/novaconversa — começa outra conversa com o assistente
			/sair — desvincula este chat
			Qualquer outro texto vai para o assistente (se estiver ativo).""";

	private final TelegramClient client;
	private final TelegramService service;
	private final TelegramLinkRepository links;
	private final DashboardService dashboard;
	private final TaskService tasks;
	private final ReviewService reviews;
	private final AssistantService assistant;
	private final ActionService actions;
	private final UserService users;
	private final Clock clock;
	private final Map<Long, List<Instant>> pairingFailures = new ConcurrentHashMap<>();

	TelegramBot(TelegramClient client, TelegramService service, TelegramLinkRepository links,
			DashboardService dashboard, TaskService tasks, ReviewService reviews, AssistantService assistant,
			ActionService actions, UserService users, Clock clock) {
		this.client = client;
		this.service = service;
		this.links = links;
		this.dashboard = dashboard;
		this.tasks = tasks;
		this.reviews = reviews;
		this.assistant = assistant;
		this.actions = actions;
		this.users = users;
		this.clock = clock;
	}

	void handle(Update update) {
		try {
			if (update.message() != null) {
				onMessage(update.message());
			}
			else if (update.callback() != null) {
				onCallback(update.callback());
			}
		}
		catch (TelegramClient.TelegramException ex) {
			log.warn("Telegram: falha ao responder update {}: {}", update.updateId(), ex.getMessage());
		}
		catch (RuntimeException ex) {
			log.error("Telegram: erro ao processar update {} ({})", update.updateId(), ex.getClass().getSimpleName(), ex);
			Long chat = update.message() != null ? Long.valueOf(update.message().chatId())
					: update.callback() != null ? Long.valueOf(update.callback().chatId()) : null;
			if (chat != null) {
				safeSend(chat, "Algo deu errado do meu lado. Tente de novo em instantes.");
			}
		}
	}

	private void onMessage(Message m) {
		if (!"private".equals(m.chatType())) {
			client.sendMessage(m.chatId(), "Por segurança, só respondo em conversa privada.", null);
			return;
		}
		String text = m.text() == null ? "" : m.text().strip();
		if (text.isEmpty()) {
			client.sendMessage(m.chatId(), "Por enquanto só entendo texto.", null);
			return;
		}
		String command = commandOf(text);
		String arg = argOf(text);
		Optional<TelegramLink> link = links.findByChatId(m.chatId());
		if (link.isEmpty()) {
			onUnlinked(m, command, arg);
			return;
		}
		UUID userId = link.get().getUserId();
		switch (command) {
			case "/start", "/ajuda", "/help" -> client.sendMessage(m.chatId(), "Chat vinculado.\n\n" + HELP, null);
			case "/hoje" -> client.sendMessage(m.chatId(), today(userId), null);
			case "/tarefas" -> sendTasks(m.chatId(), userId);
			case "/nova" -> newTask(m.chatId(), userId, arg);
			case "/semana" -> client.sendMessage(m.chatId(), week(userId), null);
			case "/notificacoes" -> notifications(m.chatId(), link.get(), arg);
			case "/novaconversa" -> {
				service.setConversation(link.get().getId(), null);
				client.sendMessage(m.chatId(), "Pronto: a próxima mensagem começa uma conversa nova.", null);
			}
			case "/sair" -> client.sendMessage(m.chatId(), "Desvincular este chat da sua conta?",
					List.of(List.of(new Button("Sim, desvincular", "unlink:yes"), new Button("Cancelar", "unlink:no"))));
			default -> {
				if (command.startsWith("/")) {
					client.sendMessage(m.chatId(), "Não conheço esse comando.\n\n" + HELP, null);
				}
				else {
					ask(m.chatId(), link.get(), text);
				}
			}
		}
	}

	private void onUnlinked(Message m, String command, String arg) {
		if (!command.equals("/start") || arg.isBlank()) {
			client.sendMessage(m.chatId(), """
					Este chat ainda não está vinculado.
					No Web App, abra Configurações › Telegram, gere um código e envie aqui: /start CÓDIGO""", null);
			return;
		}
		if (tooManyFailures(m.chatId())) {
			client.sendMessage(m.chatId(), "Muitas tentativas. Aguarde uma hora e gere um código novo.", null);
			return;
		}
		Optional<UUID> user = service.pair(arg, m.chatId(), m.username());
		if (user.isEmpty()) {
			pairingFailures.computeIfAbsent(m.chatId(), k -> new ArrayList<>()).add(clock.instant());
			client.sendMessage(m.chatId(), "Código inválido ou expirado. Gere outro no Web App.", null);
			return;
		}
		pairingFailures.remove(m.chatId());
		log.info("Telegram: chat vinculado à conta {}", user.get());
		client.sendMessage(m.chatId(), "Pronto, chat vinculado à sua conta do Assistente CG.\n\n" + HELP, null);
	}

	private boolean tooManyFailures(long chatId) {
		List<Instant> list = pairingFailures.get(chatId);
		if (list == null) {
			return false;
		}
		Instant cutoff = clock.instant().minus(1, ChronoUnit.HOURS);
		synchronized (list) {
			list.removeIf(i -> i.isBefore(cutoff));
			return list.size() >= MAX_PAIRING_FAILURES;
		}
	}

	private void onCallback(Callback c) {
		Optional<TelegramLink> link = links.findByChatId(c.chatId());
		if (link.isEmpty()) {
			client.answerCallback(c.id(), "Chat não vinculado.");
			return;
		}
		UUID userId = link.get().getUserId();
		String[] parts = c.data().split(":", 3);
		try {
			switch (parts[0]) {
				case "done" -> {
					TaskService.CompletionResult r = tasks.complete(userId, UUID.fromString(parts[1]));
					client.answerCallback(c.id(), "Concluída");
					String next = r.next() == null ? "" : "\nPróxima ocorrência: " + date(r.next().dueDate() != null
							? r.next().dueDate() : r.next().plannedDate());
					client.sendMessage(c.chatId(), "✓ " + r.task().title() + next, null);
				}
				case "act" -> {
					UUID id = UUID.fromString(parts[2]);
					ActionResponse a = "ok".equals(parts[1]) ? actions.confirm(userId, id) : actions.reject(userId, id);
					client.answerCallback(c.id(), "ok".equals(parts[1]) ? "Confirmado" : "Recusado");
					String outcome = switch (a.status()) {
						case CONFIRMED -> "Feito: " + (a.result() == null ? a.summary() : a.result());
						case REJECTED -> "Recusado: " + a.summary();
						case FAILED -> "Não deu certo: " + a.result();
						default -> a.summary();
					};
					client.sendMessage(c.chatId(), outcome, null);
				}
				case "unlink" -> {
					if ("yes".equals(parts[1])) {
						service.unlink(userId);
						client.answerCallback(c.id(), "Desvinculado");
						client.sendMessage(c.chatId(), "Chat desvinculado. Nenhum dado seu é acessível por aqui agora.", null);
					}
					else {
						client.answerCallback(c.id(), "Cancelado");
					}
				}
				default -> client.answerCallback(c.id(), "Botão desconhecido.");
			}
		}
		catch (ApiException ex) {
			client.answerCallback(c.id(), shorten(ex.getMessage(), 180));
		}
		catch (IllegalArgumentException | ArrayIndexOutOfBoundsException ex) {
			client.answerCallback(c.id(), "Botão inválido.");
		}
	}

	private void ask(long chatId, TelegramLink link, String text) {
		if (!assistant.status().configured()) {
			client.sendMessage(chatId, "O assistente com IA não está ativo neste servidor. Use os comandos:\n\n" + HELP, null);
			return;
		}
		if (text.length() > MAX_TEXT) {
			client.sendMessage(chatId, "Mensagem longa demais (máximo de " + MAX_TEXT + " caracteres).", null);
			return;
		}
		client.typing(chatId);
		ChatResponse r;
		try {
			r = chat(link, text);
		}
		catch (ApiException ex) {
			client.sendMessage(chatId, ex.getMessage(), null);
			return;
		}
		sendLong(chatId, r.reply().content());
		for (ActionResponse a : r.actions()) {
			client.sendMessage(chatId, "Proposta: " + a.summary(), List.of(List.of(
					new Button("Confirmar", "act:ok:" + a.id()), new Button("Recusar", "act:no:" + a.id()))));
		}
	}

	private ChatResponse chat(TelegramLink link, String text) {
		UUID userId = link.getUserId();
		try {
			ChatResponse r = assistant.chat(userId, new ChatRequest(link.getConversationId(), text));
			service.setConversation(link.getId(), r.conversationId());
			return r;
		}
		catch (ApiException ex) {
			if (ex.status() == HttpStatus.NOT_FOUND && link.getConversationId() != null) {
				// A conversa foi apagada no Web App: começa outra.
				ChatResponse r = assistant.chat(userId, new ChatRequest(null, text));
				service.setConversation(link.getId(), r.conversationId());
				return r;
			}
			throw ex;
		}
	}

	private void sendTasks(long chatId, UUID userId) {
		List<TaskResponse> list = Stream.concat(tasks.list(userId, TaskView.OVERDUE, null).stream(),
				tasks.list(userId, TaskView.TODAY, null).stream())
			.distinct()
			.limit(10)
			.toList();
		if (list.isEmpty()) {
			client.sendMessage(chatId, "Nenhuma tarefa aberta para hoje nem atrasada.", null);
			return;
		}
		StringBuilder sb = new StringBuilder("Tarefas de hoje e atrasadas:\n");
		List<List<Button>> rows = new ArrayList<>();
		List<Button> row = new ArrayList<>();
		for (int i = 0; i < list.size(); i++) {
			TaskResponse t = list.get(i);
			sb.append('\n').append(i + 1).append(". ").append(t.title());
			if (t.overdue()) {
				sb.append(" (atrasada, prazo ").append(date(t.dueDate())).append(')');
			}
			row.add(new Button("✓ " + (i + 1), "done:" + t.id()));
			if (row.size() == 5) {
				rows.add(row);
				row = new ArrayList<>();
			}
		}
		if (!row.isEmpty()) {
			rows.add(row);
		}
		sb.append("\n\nToque no número para concluir.");
		client.sendMessage(chatId, sb.toString(), rows);
	}

	private void newTask(long chatId, UUID userId, String title) {
		if (title.isBlank()) {
			client.sendMessage(chatId, "Escreva a tarefa depois do comando, por exemplo: /nova pagar o condomínio", null);
			return;
		}
		if (title.length() > 200) {
			client.sendMessage(chatId, "Tarefa longa demais: máximo de 200 caracteres.", null);
			return;
		}
		try {
			TaskResponse t = tasks.create(userId,
					new TaskRequest(title, null, false, false, null, null, null, null, null, null));
			client.sendMessage(chatId, "Tarefa criada (sem data): " + t.title(), null);
		}
		catch (ApiException ex) {
			client.sendMessage(chatId, ex.getMessage(), null);
		}
	}

	private void notifications(long chatId, TelegramLink link, String arg) {
		boolean notify = link.isNotifyDaily();
		int hour = link.getDailyHour();
		if (arg.isBlank()) {
			notify = !notify;
		}
		else {
			try {
				hour = Integer.parseInt(arg.replace("h", "").strip());
			}
			catch (NumberFormatException ex) {
				hour = -1;
			}
			if (hour < 0 || hour > 23) {
				client.sendMessage(chatId, "Informe uma hora entre 0 e 23, por exemplo: /notificacoes 7", null);
				return;
			}
			notify = true;
		}
		service.updateSettings(link.getUserId(), new TelegramDtos.SettingsRequest(notify, hour));
		client.sendMessage(chatId, notify ? "Resumo diário ligado, às " + hour + "h (seu fuso)." : "Resumo diário desligado.", null);
	}

	/** Resumo do dia, também usado na notificação diária. Só dados registrados. */
	String today(UUID userId) {
		DashboardResponse d = dashboard.today(userId);
		LocalDate day = d.date();
		StringBuilder sb = new StringBuilder("Hoje, ")
			.append(day.getDayOfWeek().getDisplayName(TextStyle.FULL, Locale.forLanguageTag("pt-BR")))
			.append(' ').append(date(day)).append('\n');
		if (!d.events().isEmpty()) {
			sb.append("\nCompromissos:");
			d.events().forEach(e -> sb.append("\n• ")
				.append(e.allDay() || e.startTime() == null ? "dia todo" : e.startTime().toString())
				.append(' ').append(e.title()));
			sb.append('\n');
		}
		if (!d.priorities().isEmpty()) {
			sb.append("\nPrioridades:");
			d.priorities().forEach(t -> sb.append("\n• ").append(t.title()));
			sb.append('\n');
		}
		sb.append("\nTarefas para hoje: ").append(d.todayTasksTotal());
		if (d.overdueTotal() > 0) {
			sb.append(" · atrasadas: ").append(d.overdueTotal());
		}
		List<String> pending = d.habits().stream().filter(h -> !h.done()).map(DashboardResponse.HabitToday::name).toList();
		if (!pending.isEmpty()) {
			sb.append("\nHábitos de hoje ainda sem marcação: ").append(String.join(", ", pending));
		}
		if (!d.alerts().isEmpty()) {
			sb.append("\n\nAtenção:");
			d.alerts().forEach(a -> sb.append("\n• ").append(a.message()));
		}
		if (d.events().isEmpty() && d.priorities().isEmpty() && d.todayTasksTotal() == 0 && d.overdueTotal() == 0
				&& d.alerts().isEmpty()) {
			sb.append("\nNada registrado para hoje.");
		}
		return sb.toString();
	}

	private String week(UUID userId) {
		Review r = reviews.review(userId, Period.WEEK, users.today(userId));
		StringBuilder sb = new StringBuilder("Semana ").append(date(r.from())).append(" a ").append(date(r.to()));
		if (r.inProgress()) {
			sb.append(" (em andamento)");
		}
		sb.append("\n\nTarefas concluídas: ").append(r.tasks().completed())
			.append(" (anterior: ").append(r.previous().tasksCompleted()).append(')');
		r.habits().stream().filter(h -> h.percent() != null)
			.forEach(h -> sb.append("\nHábito ").append(h.name()).append(": ").append(h.done()).append('/')
				.append(h.scheduled()));
		sb.append("\nPago: ").append(money(r.money().expensesPaid()))
			.append(" · recebido: ").append(money(r.money().incomeReceived()));
		sb.append("\nEstudos: ").append(r.studies().minutes()).append(" min");
		sb.append("\nTreinos: ").append(r.health().workouts());
		if (!r.attention().isEmpty()) {
			sb.append("\n\nPede atenção:");
			r.attention().forEach(a -> sb.append("\n• ").append(a));
		}
		return sb.toString();
	}

	private void sendLong(long chatId, String text) {
		String rest = text == null || text.isBlank() ? "(sem resposta)" : text;
		while (rest.length() > MAX_TEXT) {
			int cut = rest.lastIndexOf('\n', MAX_TEXT);
			if (cut < MAX_TEXT / 2) {
				cut = MAX_TEXT;
			}
			client.sendMessage(chatId, rest.substring(0, cut), null);
			rest = rest.substring(cut).stripLeading();
		}
		client.sendMessage(chatId, rest, null);
	}

	private void safeSend(long chatId, String text) {
		try {
			client.sendMessage(chatId, text, null);
		}
		catch (RuntimeException ignored) {
			// já logado acima
		}
	}

	static String commandOf(String text) {
		if (!text.startsWith("/")) {
			return "";
		}
		String first = text.split("\\s+", 2)[0].toLowerCase(Locale.ROOT);
		int at = first.indexOf('@'); // /hoje@MeuBot
		return at > 0 ? first.substring(0, at) : first;
	}

	static String argOf(String text) {
		String[] parts = text.split("\\s+", 2);
		return text.startsWith("/") && parts.length > 1 ? parts[1].strip() : "";
	}

	private static String date(LocalDate d) {
		return d == null ? "—" : d.format(DAY);
	}

	private static String money(BigDecimal v) {
		return v == null ? "—" : NumberFormat.getCurrencyInstance(Locale.forLanguageTag("pt-BR")).format(v);
	}

	private static String shorten(String s, int max) {
		return s == null ? "" : s.length() <= max ? s : s.substring(0, max - 1) + "…";
	}
}
