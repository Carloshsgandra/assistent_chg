package br.com.chg.assistente.assistant;

import static br.com.chg.assistente.assistant.FakeAiProvider.toolCall;
import static br.com.chg.assistente.assistant.FakeAiProvider.text;
import static br.com.chg.assistente.assistant.FakeAiProvider.tools;
import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;

import br.com.chg.assistente.assistant.AiProvider.Reply;
import br.com.chg.assistente.assistant.AiProvider.Role;
import br.com.chg.assistente.assistant.AiProvider.Stop;
import br.com.chg.assistente.assistant.AiProvider.ToolResult;
import br.com.chg.assistente.support.ApiTest;

@Import(AssistantIntegrationTest.FakeConfig.class)
class AssistantIntegrationTest extends ApiTest {

	@TestConfiguration
	static class FakeConfig {
		@Bean
		@Primary
		FakeAiProvider fakeAiProvider() {
			return new FakeAiProvider();
		}
	}

	@Autowired
	FakeAiProvider ai;

	private final LocalDate today = LocalDate.now(ZoneId.of("America/Sao_Paulo"));

	@BeforeEach
	void resetScript() {
		ai.reset();
	}

	@Test
	void readsRealDataThroughToolsAndOnlyProposesWrites() throws Exception {
		String token = register();
		call(token, post("/api/tasks"), """
				{"title":"Pagar boleto da faculdade","important":true,"dueDate":"%s"}""".formatted(today.minusDays(1)))
			.andExpect(status().isCreated());

		ai.then(tools(toolCall("t1", "list_tasks", Map.of("view", "OVERDUE")),
				toolCall("t2", "propose_task", Map.of("title", "Ligar para a faculdade", "plannedDate", today.toString()))))
			.then(text("Você tem 1 tarefa atrasada. Propus uma tarefa; confirme no app."));

		var chat = call(token, post("/api/assistant/chat"), """
				{"message":"O que está atrasado?"}""")
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.reply.role").value("ASSISTANT"))
			.andExpect(jsonPath("$.reply.toolsUsed", hasItem("list_tasks")))
			.andExpect(jsonPath("$.actions", hasSize(1)))
			.andExpect(jsonPath("$.actions[0].kind").value("CREATE_TASK"))
			.andExpect(jsonPath("$.actions[0].status").value("PENDING"));
		String conversationId = read(chat, "$.conversationId");
		String actionId = read(chat, "$.actions[0].id");

		// As ferramentas leem os dados reais do usuário autenticado.
		List<ToolResult> results = ai.toolResults.get(0);
		assertThat(results.get(0).error()).isFalse();
		assertThat(results.get(0).content()).contains("Pagar boleto da faculdade");
		assertThat(results.get(1).content()).contains("NÃO foi executada");
		assertThat(ai.systems.get(0)).contains(today.toString());

		// Nada foi criado antes da confirmação.
		call(token, get("/api/tasks?view=OPEN")).andExpect(jsonPath("$", hasSize(1)));

		call(token, post("/api/assistant/actions/" + actionId + "/confirm"))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.status").value("CONFIRMED"));
		call(token, get("/api/tasks?view=OPEN")).andExpect(jsonPath("$", hasSize(2)))
			.andExpect(jsonPath("$[*].title", hasItem("Ligar para a faculdade")));
		call(token, post("/api/assistant/actions/" + actionId + "/confirm"))
			.andExpect(status().isConflict())
			.andExpect(jsonPath("$.code").value("ACTION_RESOLVED"));

		// Segunda mensagem: o histórico visível volta ao modelo.
		ai.then(text("Certo."));
		call(token, post("/api/assistant/chat"), """
				{"conversationId":"%s","message":"Obrigado"}""".formatted(conversationId)).andExpect(status().isOk());
		var history = ai.histories.get(1);
		assertThat(history).hasSize(3);
		assertThat(history.get(0).role()).isEqualTo(Role.USER);
		assertThat(history.get(0).text()).isEqualTo("O que está atrasado?");
		assertThat(history.get(1).role()).isEqualTo(Role.ASSISTANT);

		call(token, get("/api/assistant/conversations/" + conversationId))
			.andExpect(jsonPath("$.messages", hasSize(4)))
			.andExpect(jsonPath("$.actions[0].status").value("CONFIRMED"));

		// Outro usuário não vê a conversa nem resolve a ação.
		String other = register();
		call(other, get("/api/assistant/conversations/" + conversationId)).andExpect(status().isNotFound());
		call(other, post("/api/assistant/actions/" + actionId + "/reject")).andExpect(status().isNotFound());
		call(other, post("/api/assistant/chat"), """
				{"conversationId":"%s","message":"oi"}""".formatted(conversationId)).andExpect(status().isNotFound());

		call(token, delete("/api/assistant/conversations/" + conversationId)).andExpect(status().isNoContent());
		call(token, get("/api/assistant/conversations")).andExpect(jsonPath("$", hasSize(0)));
		// A ação resolvida continua no histórico de ações, sem a conversa.
		call(token, get("/api/assistant/actions")).andExpect(jsonPath("$", hasSize(1)));
	}

	@Test
	void invalidToolCallsBecomeErrorsAndRejectedActionsDoNothing() throws Exception {
		String token = register();
		ai.then(tools(toolCall("a", "drop_table", Map.of()),
				toolCall("b", "get_agenda", Map.of("from", "amanhã", "to", "2026-01-01")),
				toolCall("c", "propose_task", Map.of("title", "x".repeat(250))),
				toolCall("d", "propose_memory", Map.of("category", "PREFERENCE", "content", "Prefiro estudar de manhã"))))
			.then(text("Feito."));

		var chat = call(token, post("/api/assistant/chat"), """
				{"message":"Teste"}""").andExpect(status().isOk()).andExpect(jsonPath("$.actions", hasSize(1)));
		List<ToolResult> r = ai.toolResults.get(0);
		assertThat(r).extracting(ToolResult::error).containsExactly(true, true, true, false);
		assertThat(r.get(0).content()).contains("Ferramenta desconhecida");
		assertThat(r.get(1).content()).contains("AAAA-MM-DD");
		assertThat(r.get(2).content()).contains("Máximo de 200 caracteres");

		String actionId = read(chat, "$.actions[0].id");
		call(token, post("/api/assistant/actions/" + actionId + "/reject")).andExpect(jsonPath("$.status").value("REJECTED"));
		call(token, get("/api/assistant/memories")).andExpect(jsonPath("$", hasSize(0)));
	}

	@Test
	void memoriesAreEditableAndReachTheSystemPrompt() throws Exception {
		String token = register();
		String id = read(call(token, post("/api/assistant/memories"), """
				{"category":"ROUTINE","content":"Treino às 6h nas segundas"}""").andExpect(status().isCreated())
			.andExpect(jsonPath("$.source").value("USER")), "$.id");
		call(token, post("/api/assistant/memories"), """
				{"category":"ROUTINE","content":" "}""").andExpect(status().isBadRequest());

		ai.then(text("Ok."));
		call(token, post("/api/assistant/chat"), """
				{"message":"Planeje minha segunda"}""").andExpect(status().isOk());
		assertThat(ai.systems.get(0)).contains("Treino às 6h nas segundas");

		call(token, delete("/api/assistant/memories/" + id)).andExpect(status().isNoContent());
		String other = register();
		call(other, delete("/api/assistant/memories/" + id)).andExpect(status().isNotFound());
	}

	@Test
	void loopStopsAfterTooManyToolRoundsAndProviderErrorsAreReported() throws Exception {
		String token = register();
		for (int i = 0; i < 12; i++) {
			ai.then(tools(toolCall("r" + i, "get_today", Map.of())));
		}
		call(token, post("/api/assistant/chat"), """
				{"message":"Loop"}""").andExpect(status().isOk())
			.andExpect(jsonPath("$.reply.content").value(org.hamcrest.Matchers.containsString("consultas demais")));
		assertThat(ai.toolResults).hasSize(8);

		ai.reset();
		ai.then(new Reply("", List.of(), Stop.REFUSAL));
		call(token, post("/api/assistant/chat"), """
				{"message":"?"}""").andExpect(jsonPath("$.refused").value(true));

		ai.reset();
		ai.failure = new AiProvider.ProviderException("O provedor de IA retornou um erro (500). Tente novamente.", false, null);
		call(token, post("/api/assistant/chat"), """
				{"message":"Falha"}""").andExpect(status().isBadGateway())
			.andExpect(jsonPath("$.code").value("AI_PROVIDER_ERROR"));
		// A conversa criada para a mensagem que falhou não fica órfã.
		call(token, get("/api/assistant/conversations")).andExpect(jsonPath("$", hasSize(2)));
	}

	@Test
	void exportIncludesAssistantData() throws Exception {
		String token = register();
		call(token, post("/api/assistant/memories"), """
				{"category":"FACT","content":"Curso ADS"}""").andExpect(status().isCreated());
		call(token, get("/api/users/me/export")).andExpect(status().isOk())
			.andExpect(jsonPath("$.assistant.memories[0].content").value("Curso ADS"));
	}
}
