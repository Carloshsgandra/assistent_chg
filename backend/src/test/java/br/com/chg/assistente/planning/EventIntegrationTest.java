package br.com.chg.assistente.planning;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;

import br.com.chg.assistente.support.ApiTest;

class EventIntegrationTest extends ApiTest {

	@Test
	void recurringRoutineExpandsAndSkipsOccurrences() throws Exception {
		String token = register();
		// Faculdade: seg/qua, 19h–22h, de 2026-12-07 até 2026-12-31
		String id = read(call(token, post("/api/events"), """
				{"title":"Faculdade","category":"COLLEGE","kind":"FIXED","date":"2026-12-07",
				 "startTime":"19:00","endTime":"22:00","repeatDays":["MONDAY","WEDNESDAY"],"repeatUntil":"2026-12-31"}
				""").andExpect(status().isCreated()).andExpect(jsonPath("$.repeatDays.length()").value(2)), "$.id");
		call(token, post("/api/events"), """
				{"title":"Jantar","category":"RELATIONSHIP","kind":"FLEXIBLE","date":"2026-12-09","startTime":"20:00","endTime":"21:30"}
				""").andExpect(status().isCreated());
		call(token, post("/api/events"), """
				{"title":"Feriado","category":"REST","kind":"FIXED","date":"2026-12-08"}
				""").andExpect(status().isCreated());

		call(token, get("/api/events").param("from", "2026-12-07").param("to", "2026-12-13"))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.length()").value(4))
			.andExpect(jsonPath("$[0].date").value("2026-12-07"))
			.andExpect(jsonPath("$[1].title").value("Feriado"))
			.andExpect(jsonPath("$[1].allDay").value(true))
			.andExpect(jsonPath("$[2].title").value("Faculdade"))
			.andExpect(jsonPath("$[3].title").value("Jantar"));

		call(token, delete("/api/events/" + id + "/occurrences/2026-12-09")).andExpect(status().isOk())
			.andExpect(jsonPath("$.skippedDates[0]").value("2026-12-09"));
		call(token, delete("/api/events/" + id + "/occurrences/2026-12-10")).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.code").value("NO_OCCURRENCE"));
		call(token, get("/api/events").param("from", "2026-12-07").param("to", "2026-12-13"))
			.andExpect(jsonPath("$.length()").value(3));

		// Depois do fim da repetição não há ocorrências.
		call(token, get("/api/events").param("from", "2027-01-01").param("to", "2027-01-31"))
			.andExpect(jsonPath("$.length()").value(0));

		call(token, put("/api/events/" + id), """
				{"title":"Faculdade (noite)","category":"COLLEGE","kind":"FIXED","date":"2026-12-07",
				 "startTime":"19:00","endTime":"22:30","repeatDays":["MONDAY"]}
				""").andExpect(status().isOk()).andExpect(jsonPath("$.repeatUntil").doesNotExist());
		call(token, delete("/api/events/" + id)).andExpect(status().isNoContent());
		call(token, get("/api/events/" + id)).andExpect(status().isNotFound());
	}

	@Test
	void validatesTimesAndRange() throws Exception {
		String token = register();
		call(token, post("/api/events"), """
				{"title":"X","category":"WORK","kind":"FIXED","date":"2026-12-07","startTime":"10:00","endTime":"09:00"}
				""").andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_TIME"));
		call(token, post("/api/events"), """
				{"title":"X","category":"WORK","kind":"FIXED","date":"2026-12-07","startTime":"10:00"}
				""").andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_TIME"));
		call(token, post("/api/events"), """
				{"title":"Foco","category":"STUDY","kind":"TIME_BLOCK","date":"2026-12-07"}
				""").andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("TIME_BLOCK_NEEDS_TIME"));
		call(token, post("/api/events"), """
				{"title":"","date":null}
				""").andExpect(status().isBadRequest()).andExpect(jsonPath("$.errors.title").exists());
		call(token, get("/api/events").param("from", "2026-01-01").param("to", "2026-12-31"))
			.andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_RANGE"));
	}

	@Test
	void timeBlockLinksToOwnTaskOnly() throws Exception {
		String alice = register();
		String bob = register();
		String task = read(call(alice, post("/api/tasks"), "{\"title\":\"Estudar\"}"), "$.id");
		String block = """
				{"title":"Bloco de estudo","category":"STUDY","kind":"TIME_BLOCK","date":"2026-12-07","startTime":"07:00","endTime":"08:00","taskId":"%s"}
				""".formatted(task);
		call(alice, post("/api/events"), block).andExpect(status().isCreated()).andExpect(jsonPath("$.taskId").value(task));
		call(bob, post("/api/events"), block).andExpect(status().isNotFound());
	}
}
