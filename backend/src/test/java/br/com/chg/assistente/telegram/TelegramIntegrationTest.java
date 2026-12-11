package br.com.chg.assistente.telegram;

import static br.com.chg.assistente.assistant.FakeAiProvider.text;
import static br.com.chg.assistente.assistant.FakeAiProvider.toolCall;
import static br.com.chg.assistente.assistant.FakeAiProvider.tools;
import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;

import br.com.chg.assistente.assistant.FakeAiProvider;
import br.com.chg.assistente.support.ApiTest;
import br.com.chg.assistente.telegram.TelegramClient.Callback;
import br.com.chg.assistente.telegram.TelegramClient.Message;
import br.com.chg.assistente.telegram.TelegramClient.Update;

@Import(TelegramIntegrationTest.FakeConfig.class)
class TelegramIntegrationTest extends ApiTest {

	@TestConfiguration
	static class FakeConfig {
		@Bean
		@Primary
		FakeTelegramClient fakeTelegramClient() {
			return new FakeTelegramClient();
		}

		@Bean
		@Primary
		FakeAiProvider fakeAiProviderForTelegram() {
			return new FakeAiProvider();
		}
	}

	private static final AtomicLong CHATS = new AtomicLong(9_000);
	private static final AtomicLong UPDATES = new AtomicLong(1);

	@Autowired
	FakeTelegramClient telegram;

	@Autowired
	FakeAiProvider ai;

	@Autowired
	TelegramBot bot;

	@Autowired
	DailyDigestJob digest;

	@Autowired
	TelegramLinkRepository links;

	@BeforeEach
	void reset() {
		ai.reset();
	}

	private void say(long chat, String text) {
		bot.handle(new Update(UPDATES.getAndIncrement(), new Message(chat, "private", "carlos", text), null));
	}

	private void press(long chat, String data) {
		bot.handle(new Update(UPDATES.getAndIncrement(), null, new Callback("cb" + UPDATES.get(), chat, data)));
	}

	private String lastText(long chat) {
		return telegram.last(chat).text();
	}

	/** Registra uma conta e vincula um chat novo a ela pelo fluxo real de pareamento. */
	private long linkedChat(String token) throws Exception {
		long chat = CHATS.incrementAndGet();
		String code = read(call(token, post("/api/telegram/pairing-code")).andExpect(status().isCreated()), "$.code");
		say(chat, "/start " + code);
		assertThat(lastText(chat)).contains("vinculado");
		return chat;
	}

	@Test
	void pairsOnlyWithValidSingleUseCode() throws Exception {
		String token = register();
		call(token, get("/api/telegram/status"))
			.andExpect(jsonPath("$.configured").value(true))
			.andExpect(jsonPath("$.linked").value(false))
			.andExpect(jsonPath("$.botUsername").value("AssistenteCgTesteBot"));

		var pairing = call(token, post("/api/telegram/pairing-code")).andExpect(status().isCreated());
		String code = read(pairing, "$.code");
		assertThat(code).hasSize(10);
		assertThat((String) read(pairing, "$.deepLink")).isEqualTo("https://t.me/AssistenteCgTesteBot?start=" + code);

		long chat = CHATS.incrementAndGet();
		say(chat, "/hoje");
		assertThat(lastText(chat)).contains("ainda não está vinculado");
		say(chat, "/start ERRADO1234");
		assertThat(lastText(chat)).contains("inválido");

		// Grupos nunca são vinculados nem respondem com dados.
		bot.handle(new Update(UPDATES.getAndIncrement(), new Message(-55, "group", "x", "/start " + code), null));
		assertThat(lastText(-55)).contains("conversa privada");

		say(chat, "/start " + code.toLowerCase());
		assertThat(lastText(chat)).contains("vinculado à sua conta");
		call(token, get("/api/telegram/status"))
			.andExpect(jsonPath("$.linked").value(true))
			.andExpect(jsonPath("$.username").value("carlos"));

		// Código é de uso único e a conta não gera outro enquanto vinculada.
		long other = CHATS.incrementAndGet();
		say(other, "/start " + code);
		assertThat(lastText(other)).contains("inválido");
		call(token, post("/api/telegram/pairing-code"))
			.andExpect(status().isConflict())
			.andExpect(jsonPath("$.code").value("TELEGRAM_ALREADY_LINKED"));
	}

	@Test
	void blocksPairingAfterRepeatedFailures() {
		long chat = CHATS.incrementAndGet();
		for (int i = 0; i < 5; i++) {
			say(chat, "/start ZZZZZZZZZ" + i);
		}
		say(chat, "/start QUALQUER123");
		assertThat(lastText(chat)).contains("Muitas tentativas");
	}

	@Test
	void commandsUseTheLinkedAccountData() throws Exception {
		String token = register();
		long chat = linkedChat(token);

		say(chat, "/nova Comprar ração");
		assertThat(lastText(chat)).isEqualTo("Tarefa criada (sem data): Comprar ração");
		call(token, get("/api/tasks?view=NO_DATE")).andExpect(jsonPath("$[0].title").value("Comprar ração"));

		String today = ZonedDateTime.now(ZoneId.of("America/Sao_Paulo")).toLocalDate().toString();
		String taskId = read(call(token, post("/api/tasks"), """
				{"title":"Enviar relatório","plannedDate":"%s"}""".formatted(today)).andExpect(status().isCreated()), "$.id");

		say(chat, "/hoje");
		assertThat(lastText(chat)).contains("Tarefas para hoje: 1");

		say(chat, "/tarefas");
		var list = telegram.last(chat);
		assertThat(list.text()).contains("1. Enviar relatório");
		assertThat(list.buttons().get(0).get(0).callbackData()).isEqualTo("done:" + taskId);

		press(chat, "done:" + taskId);
		assertThat(lastText(chat)).isEqualTo("✓ Enviar relatório");
		call(token, get("/api/tasks/" + taskId)).andExpect(jsonPath("$.status").value("DONE"));

		// Tarefa de outra conta: não encontrada, nada muda.
		String stranger = register();
		String foreign = read(call(stranger, post("/api/tasks"), """
				{"title":"Alheia"}""").andExpect(status().isCreated()), "$.id");
		press(chat, "done:" + foreign);
		assertThat(telegram.callbackAnswers.getLast()).contains("não encontrada");
		call(stranger, get("/api/tasks/" + foreign)).andExpect(jsonPath("$.status").value("OPEN"));

		// Botão vindo de chat não vinculado é recusado.
		press(CHATS.incrementAndGet(), "done:" + taskId);
		assertThat(telegram.callbackAnswers.getLast()).isEqualTo("Chat não vinculado.");

		say(chat, "/semana");
		assertThat(lastText(chat)).contains("Tarefas concluídas: 1");

		say(chat, "/inexistente");
		assertThat(lastText(chat)).contains("Não conheço esse comando");
	}

	@Test
	void freeTextGoesToAssistantAndProposalsNeedConfirmation() throws Exception {
		String token = register();
		long chat = linkedChat(token);

		ai.then(tools(toolCall("t1", "propose_task", Map.of("title", "Ligar para o banco"))))
			.then(text("Propus uma tarefa."));
		say(chat, "Me lembra de ligar para o banco");

		var sent = telegram.to(chat);
		assertThat(sent.get(sent.size() - 2).text()).isEqualTo("Propus uma tarefa.");
		var proposal = sent.getLast();
		assertThat(proposal.text()).startsWith("Proposta:");
		String confirm = proposal.buttons().get(0).get(0).callbackData();
		assertThat(confirm).startsWith("act:ok:");
		call(token, get("/api/tasks?view=OPEN")).andExpect(jsonPath("$", hasSize(0)));

		press(chat, confirm);
		assertThat(lastText(chat)).startsWith("Feito:");
		call(token, get("/api/tasks?view=OPEN")).andExpect(jsonPath("$[0].title").value("Ligar para o banco"));
		press(chat, confirm);
		assertThat(telegram.callbackAnswers.getLast()).isNotBlank();

		// A conversa continua entre mensagens e aparece no Web App.
		ai.then(text("Segunda resposta."));
		say(chat, "E agora?");
		assertThat(ai.histories.getLast()).hasSize(3);
		call(token, get("/api/assistant/conversations")).andExpect(jsonPath("$", hasSize(1)));

		say(chat, "/novaconversa");
		ai.then(text("Nova."));
		say(chat, "Oi");
		assertThat(ai.histories.getLast()).hasSize(1);
		call(token, get("/api/assistant/conversations")).andExpect(jsonPath("$", hasSize(2)));
	}

	@Test
	void settingsDigestUnlinkAndExport() throws Exception {
		String token = register();
		long chat = linkedChat(token);

		call(token, put("/api/telegram/settings"), """
				{"notifyDaily":true,"dailyHour":25}""").andExpect(status().isBadRequest());
		say(chat, "/notificacoes 8");
		assertThat(lastText(chat)).contains("às 8h");
		call(token, get("/api/telegram/status")).andExpect(jsonPath("$.dailyHour").value(8));

		int hour = ZonedDateTime.now(ZoneId.of("America/Sao_Paulo")).getHour();
		call(token, put("/api/telegram/settings"), """
				{"notifyDaily":true,"dailyHour":%d}""".formatted(hour)).andExpect(status().isOk());
		TelegramLink link = links.findByChatId(chat).orElseThrow();
		assertThat(digest.sendIfDue(link)).isTrue();
		assertThat(lastText(chat)).startsWith("Hoje,");
		assertThat(digest.sendIfDue(links.findByChatId(chat).orElseThrow())).isFalse();

		call(token, get("/api/users/me/export")).andExpect(jsonPath("$.telegram.chatId").value(chat));

		press(chat, "unlink:yes");
		assertThat(lastText(chat)).contains("desvinculado");
		say(chat, "/hoje");
		assertThat(lastText(chat)).contains("ainda não está vinculado");
		call(token, get("/api/telegram/status")).andExpect(jsonPath("$.linked").value(false));
		call(token, delete("/api/telegram/link")).andExpect(status().isNotFound());
	}
}
