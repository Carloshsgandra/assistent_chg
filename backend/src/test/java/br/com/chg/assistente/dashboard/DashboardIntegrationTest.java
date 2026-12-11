package br.com.chg.assistente.dashboard;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;
import java.time.ZoneId;

import org.junit.jupiter.api.Test;

import br.com.chg.assistente.support.ApiTest;

class DashboardIntegrationTest extends ApiTest {

	@Test
	void emptyAccountHasNoInventedData() throws Exception {
		String token = register();
		call(token, get("/api/dashboard")).andExpect(status().isOk())
			.andExpect(jsonPath("$.events.length()").value(0))
			.andExpect(jsonPath("$.priorities.length()").value(0))
			.andExpect(jsonPath("$.habits.length()").value(0))
			.andExpect(jsonPath("$.goals.length()").value(0))
			.andExpect(jsonPath("$.alerts.length()").value(0))
			.andExpect(jsonPath("$.week.tasksCompleted").value(0))
			.andExpect(jsonPath("$.week.habitConsistency").doesNotExist());
	}

	@Test
	void aggregatesTheDayAndRaisesHonestAlerts() throws Exception {
		String token = register();
		LocalDate today = LocalDate.now(ZoneId.of("America/Sao_Paulo"));

		call(token, post("/api/events"), """
				{"title":"Trabalho","category":"WORK","kind":"FIXED","date":"%s","startTime":"08:00","endTime":"17:00"}
				""".formatted(today)).andExpect(status().isCreated());
		String a = read(call(token, post("/api/tasks"), """
				{"title":"Trabalho da faculdade","dueDate":"%s","estimateMinutes":120,"important":true}
				""".formatted(today)), "$.id");
		call(token, post("/api/tasks"), """
				{"title":"Conta atrasada","dueDate":"%s"}
				""".formatted(today.minusDays(3)));
		call(token, post("/api/goals"), "{\"title\":\"Ser fluente\",\"category\":\"EDUCATION\",\"targetYear\":2027}");
		call(token, post("/api/habits"), "{\"name\":\"Alongar\",\"days\":[\"MONDAY\",\"TUESDAY\",\"WEDNESDAY\",\"THURSDAY\",\"FRIDAY\",\"SATURDAY\",\"SUNDAY\"]}");

		call(token, get("/api/dashboard")).andExpect(status().isOk())
			.andExpect(jsonPath("$.date").value(today.toString()))
			.andExpect(jsonPath("$.events[0].title").value("Trabalho"))
			.andExpect(jsonPath("$.todayTasksTotal").value(2))
			.andExpect(jsonPath("$.overdueTotal").value(1))
			.andExpect(jsonPath("$.habits[0].name").value("Alongar"))
			.andExpect(jsonPath("$.habits[0].done").value(false))
			.andExpect(jsonPath("$.goals[0].hasPlan").value(false))
			.andExpect(jsonPath("$.load.eventMinutes").value(540))
			.andExpect(jsonPath("$.load.taskMinutes").value(120))
			.andExpect(jsonPath("$.load.tasksWithoutEstimate").value(1))
			.andExpect(jsonPath("$.alerts[?(@.code=='OVERDUE_TASKS')]").exists())
			.andExpect(jsonPath("$.alerts[?(@.code=='OVERLOADED_DAY')]").exists())
			.andExpect(jsonPath("$.alerts[?(@.code=='NO_PRIORITIES')]").exists())
			.andExpect(jsonPath("$.alerts[?(@.code=='GOALS_WITHOUT_PLAN')]").exists());

		call(token, put("/api/tasks/priorities"), "{\"taskIds\":[\"" + a + "\"]}").andExpect(status().isOk());
		call(token, post("/api/tasks/" + a + "/complete")).andExpect(status().isOk());
		call(token, get("/api/dashboard"))
			.andExpect(jsonPath("$.priorities[0].status").value("DONE"))
			.andExpect(jsonPath("$.todayTasksTotal").value(1))
			.andExpect(jsonPath("$.week.tasksCompleted").value(1))
			.andExpect(jsonPath("$.alerts[?(@.code=='NO_PRIORITIES')]").isEmpty());
	}
}
