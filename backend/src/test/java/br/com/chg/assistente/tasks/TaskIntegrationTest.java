package br.com.chg.assistente.tasks;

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

class TaskIntegrationTest extends ApiTest {

	private final LocalDate today = LocalDate.now(ZoneId.of("America/Sao_Paulo"));

	private String create(String token, String json) throws Exception {
		return read(call(token, post("/api/tasks"), json).andExpect(status().isCreated()), "$.id");
	}

	@Test
	void crudAndViews() throws Exception {
		String token = register();
		String todayTask = create(token, """
				{"title":"Entregar relatório","important":true,"urgent":true,"dueDate":"%s","estimateMinutes":60,"area":"WORK"}
				""".formatted(today));
		create(token, """
				{"title":"Pagar boleto","dueDate":"%s"}
				""".formatted(today.minusDays(2)));
		create(token, """
				{"title":"Estudar Spring","plannedDate":"%s"}
				""".formatted(today.plusDays(3)));
		create(token, """
				{"title":"Ideia solta"}
				""");

		call(token, get("/api/tasks").param("view", "TODAY")).andExpect(status().isOk())
			.andExpect(jsonPath("$.length()").value(2))
			.andExpect(jsonPath("$[0].title").value("Pagar boleto"))
			.andExpect(jsonPath("$[0].overdue").value(true))
			.andExpect(jsonPath("$[1].quadrant").value("DO"));
		call(token, get("/api/tasks").param("view", "OVERDUE")).andExpect(jsonPath("$.length()").value(1));
		call(token, get("/api/tasks").param("view", "UPCOMING")).andExpect(jsonPath("$[0].title").value("Estudar Spring"));
		call(token, get("/api/tasks").param("view", "NO_DATE")).andExpect(jsonPath("$[0].title").value("Ideia solta"));

		call(token, put("/api/tasks/" + todayTask), """
				{"title":"Entregar relatório final","important":true,"urgent":false,"dueDate":"%s"}
				""".formatted(today)).andExpect(status().isOk())
			.andExpect(jsonPath("$.title").value("Entregar relatório final"))
			.andExpect(jsonPath("$.quadrant").value("PLAN"));

		call(token, post("/api/tasks/" + todayTask + "/complete")).andExpect(status().isOk())
			.andExpect(jsonPath("$.task.status").value("DONE"))
			.andExpect(jsonPath("$.next").doesNotExist());
		call(token, post("/api/tasks/" + todayTask + "/complete")).andExpect(status().isConflict());
		call(token, get("/api/tasks").param("view", "DONE")).andExpect(jsonPath("$.length()").value(1));
		call(token, post("/api/tasks/" + todayTask + "/reopen")).andExpect(jsonPath("$.status").value("OPEN"));

		call(token, delete("/api/tasks/" + todayTask)).andExpect(status().isNoContent());
		call(token, get("/api/tasks/" + todayTask)).andExpect(status().isNotFound());
	}

	@Test
	void validation() throws Exception {
		String token = register();
		call(token, post("/api/tasks"), """
				{"title":"","estimateMinutes":0}
				""").andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.errors.title").exists())
			.andExpect(jsonPath("$.errors.estimateMinutes").exists());
		call(token, post("/api/tasks"), """
				{"title":"Academia","recurrence":"DAILY"}
				""").andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.code").value("RECURRENCE_NEEDS_DATE"));
		call(token, post("/api/tasks"), """
				{"title":"X","goalId":"00000000-0000-0000-0000-000000000001"}
				""").andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.code").value("GOAL_NOT_FOUND"));
	}

	@Test
	void recurringTaskSpawnsNextOccurrenceOnlyOnce() throws Exception {
		String token = register();
		String id = create(token, """
				{"title":"Revisar finanças","plannedDate":"2026-12-07","recurrence":"WEEKLY"}
				""");
		call(token, post("/api/tasks/" + id + "/complete")).andExpect(status().isOk())
			.andExpect(jsonPath("$.next.plannedDate").value("2026-12-14"))
			.andExpect(jsonPath("$.next.recurrence").value("WEEKLY"));
		call(token, post("/api/tasks/" + id + "/reopen")).andExpect(status().isOk());
		call(token, post("/api/tasks/" + id + "/complete")).andExpect(jsonPath("$.next").doesNotExist());
	}

	@Test
	void dailyPrioritiesLimitedToThree() throws Exception {
		String token = register();
		String a = create(token, "{\"title\":\"A\"}");
		String b = create(token, "{\"title\":\"B\"}");
		String c = create(token, "{\"title\":\"C\"}");
		String d = create(token, "{\"title\":\"D\"}");

		call(token, put("/api/tasks/priorities"), """
				{"taskIds":["%s","%s","%s","%s"]}
				""".formatted(a, b, c, d)).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.code").value("TOO_MANY_PRIORITIES"));

		call(token, put("/api/tasks/priorities"), """
				{"taskIds":["%s","%s"]}
				""".formatted(c, a)).andExpect(status().isOk())
			.andExpect(jsonPath("$.length()").value(2))
			.andExpect(jsonPath("$[0].title").value("C"));

		call(token, get("/api/tasks/priorities")).andExpect(jsonPath("$[1].title").value("A"));
		call(token, delete("/api/tasks/" + c)).andExpect(status().isNoContent());
		call(token, get("/api/tasks/priorities")).andExpect(jsonPath("$.length()").value(1));
	}

	@Test
	void usersCannotSeeOrTouchEachOthersTasks() throws Exception {
		String alice = register();
		String bob = register();
		String id = create(alice, "{\"title\":\"Privada\"}");

		call(bob, get("/api/tasks/" + id)).andExpect(status().isNotFound());
		call(bob, put("/api/tasks/" + id), "{\"title\":\"hack\"}").andExpect(status().isNotFound());
		call(bob, delete("/api/tasks/" + id)).andExpect(status().isNotFound());
		call(bob, put("/api/tasks/priorities"), "{\"taskIds\":[\"" + id + "\"]}").andExpect(status().isBadRequest());
		call(bob, get("/api/tasks")).andExpect(jsonPath("$.length()").value(0));
		call(alice, get("/api/tasks/" + id)).andExpect(status().isOk());
	}
}
