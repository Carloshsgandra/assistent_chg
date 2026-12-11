package br.com.chg.assistente.assistant;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;

import br.com.chg.assistente.support.ApiTest;

/** Sem ANTHROPIC_API_KEY o assistente se declara indisponível em vez de simular respostas. */
class AssistantDisabledIntegrationTest extends ApiTest {

	@Test
	void reportsNotConfiguredWithoutKey() throws Exception {
		String token = register();
		call(token, get("/api/assistant/status")).andExpect(status().isOk())
			.andExpect(jsonPath("$.configured").value(false))
			.andExpect(jsonPath("$.model").doesNotExist());
		call(token, post("/api/assistant/chat"), """
				{"message":"Oi"}""").andExpect(status().isServiceUnavailable())
			.andExpect(jsonPath("$.code").value("AI_NOT_CONFIGURED"));
		call(token, get("/api/assistant/memories")).andExpect(status().isOk());
	}
}
