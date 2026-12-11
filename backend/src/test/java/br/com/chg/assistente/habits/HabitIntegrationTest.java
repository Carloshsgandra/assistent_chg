package br.com.chg.assistente.habits;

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

class HabitIntegrationTest extends ApiTest {

	private final LocalDate today = LocalDate.now(ZoneId.of("America/Sao_Paulo"));

	@Test
	void createCheckUncheckAndArchive() throws Exception {
		String token = register();
		String id = read(call(token, post("/api/habits"), """
				{"name":"Ler 20 min","days":["MONDAY","TUESDAY","WEDNESDAY","THURSDAY","FRIDAY","SATURDAY","SUNDAY"]}
				""").andExpect(status().isCreated())
			.andExpect(jsonPath("$.scheduledToday").value(true))
			.andExpect(jsonPath("$.doneToday").value(false))
			.andExpect(jsonPath("$.stats.consistency").doesNotExist()), "$.id");

		call(token, put("/api/habits/" + id + "/checks/" + today)).andExpect(status().isOk())
			.andExpect(jsonPath("$.doneToday").value(true))
			.andExpect(jsonPath("$.stats.streak").value(1))
			.andExpect(jsonPath("$.stats.consistency").value(100));
		// Idempotente
		call(token, put("/api/habits/" + id + "/checks/" + today)).andExpect(jsonPath("$.checks.length()").value(1));
		call(token, put("/api/habits/" + id + "/checks/" + today.plusDays(1))).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.code").value("FUTURE_DATE"));

		call(token, delete("/api/habits/" + id + "/checks/" + today)).andExpect(jsonPath("$.doneToday").value(false));

		call(token, put("/api/habits/" + id), """
				{"name":"Ler 20 min","days":["MONDAY"],"archived":true}
				""").andExpect(jsonPath("$.archived").value(true));
		call(token, get("/api/habits")).andExpect(jsonPath("$.length()").value(0));
		call(token, get("/api/habits").param("includeArchived", "true")).andExpect(jsonPath("$.length()").value(1));
		call(token, delete("/api/habits/" + id)).andExpect(status().isNoContent());
	}

	@Test
	void requiresAtLeastOneDay() throws Exception {
		String token = register();
		call(token, post("/api/habits"), "{\"name\":\"X\",\"days\":[]}").andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.errors.days").exists());
	}

	@Test
	void isolatedBetweenUsers() throws Exception {
		String alice = register();
		String bob = register();
		String id = read(call(alice, post("/api/habits"), "{\"name\":\"Treinar\",\"days\":[\"MONDAY\"]}"), "$.id");
		call(bob, put("/api/habits/" + id + "/checks/" + today)).andExpect(status().isNotFound());
		call(bob, delete("/api/habits/" + id)).andExpect(status().isNotFound());
	}
}
