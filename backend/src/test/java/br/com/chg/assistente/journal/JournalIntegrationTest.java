package br.com.chg.assistente.journal;

import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;
import java.time.ZoneId;

import org.junit.jupiter.api.Test;

import br.com.chg.assistente.support.ApiTest;

class JournalIntegrationTest extends ApiTest {

	private final LocalDate today = LocalDate.now(ZoneId.of("America/Sao_Paulo"));

	@Test
	void entriesSearchAndMoodInsights() throws Exception {
		String token = register();
		String id = read(call(token, post("/api/journal/entries"), """
				{"kind":"DAILY","content":"Dia produtivo, terminei a API de finanças.","mood":4,"energy":3}""")
			.andExpect(status().isCreated()).andExpect(jsonPath("$.date").value(today.toString())), "$.id");
		call(token, post("/api/journal/entries"), """
				{"date":"%s","kind":"LEARNING","title":"Flyway","content":"Migrações versionadas evitam drift.","mood":2}"""
			.formatted(today)).andExpect(status().isCreated());
		call(token, post("/api/journal/entries"), """
				{"date":"%s","kind":"GRATITUDE","content":"Família."}""".formatted(today.minusDays(2)))
			.andExpect(status().isCreated());
		call(token, post("/api/journal/entries"), "{\"kind\":\"IDEA\",\"content\":\"  \"}").andExpect(status().isBadRequest());
		call(token, post("/api/journal/entries"), """
				{"date":"%s","kind":"IDEA","content":"x"}""".formatted(today.plusDays(1)))
			.andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("FUTURE_DATE"));
		call(token, post("/api/journal/entries"), "{\"kind\":\"IDEA\",\"content\":\"x\",\"mood\":9}")
			.andExpect(status().isBadRequest());

		call(token, get("/api/journal/entries?q=FLYWAY")).andExpect(jsonPath("$", hasSize(1)));
		call(token, get("/api/journal/entries?kind=GRATITUDE")).andExpect(jsonPath("$", hasSize(1)));
		call(token, get("/api/journal/insights")).andExpect(status().isOk())
			.andExpect(jsonPath("$.entries30").value(3))
			.andExpect(jsonPath("$.avgMood30").value(3.0))
			.andExpect(jsonPath("$.days", hasSize(1)));

		call(token, put("/api/journal/entries/" + id), """
				{"kind":"REFLECTION","content":"Revisto."}""").andExpect(jsonPath("$.mood").doesNotExist());
		String other = register();
		call(other, get("/api/journal/entries")).andExpect(jsonPath("$", hasSize(0)));
		call(other, delete("/api/journal/entries/" + id)).andExpect(status().isNotFound());
		call(token, get("/api/users/me/export")).andExpect(jsonPath("$.journal.entries", hasSize(3)));
	}
}
