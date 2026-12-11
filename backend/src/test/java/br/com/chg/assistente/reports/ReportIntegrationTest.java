package br.com.chg.assistente.reports;

import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;
import java.time.ZoneId;

import org.junit.jupiter.api.Test;

import br.com.chg.assistente.support.ApiTest;

class ReportIntegrationTest extends ApiTest {

	private final LocalDate today = LocalDate.now(ZoneId.of("America/Sao_Paulo"));

	@Test
	void trendsAndFinanceUseOnlyRecordedData() throws Exception {
		String token = register();
		call(token, get("/api/reports/trends?weeks=4"))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.weeks", hasSize(4)))
			.andExpect(jsonPath("$.weeks[3].tasksCompleted").value(0))
			.andExpect(jsonPath("$.weeks[3].avgSleepHours").doesNotExist());

		String task = read(call(token, post("/api/tasks"), "{\"title\":\"A\"}").andExpect(status().isCreated()), "$.id");
		call(token, post("/api/tasks/" + task + "/complete")).andExpect(status().isOk());
		call(token, put("/api/health/sleep"), "{\"date\":\"%s\",\"hours\":8}".formatted(today)).andExpect(status().isOk());
		call(token, post("/api/finance/transactions"), """
				{"kind":"EXPENSE","description":"Luz","amount":100,"dueDate":"%s","paidAmount":90,"paidDate":"%s"}"""
			.formatted(today, today)).andExpect(status().isCreated());

		call(token, get("/api/reports/trends?weeks=4"))
			.andExpect(jsonPath("$.weeks[3].tasksCompleted").value(1))
			.andExpect(jsonPath("$.weeks[3].avgSleepHours").value(8.0))
			.andExpect(jsonPath("$.weeks[3].expensesPaid").value(90));
		call(token, get("/api/reports/trends?weeks=40")).andExpect(status().isBadRequest());

		call(token, get("/api/reports/finance?months=3"))
			.andExpect(jsonPath("$.months", hasSize(3)))
			.andExpect(jsonPath("$.expenses[2]").value(90));
	}

	@Test
	void patternsRequireMinimumSampleInBothGroups() throws Exception {
		String token = register();
		// 6 dias com treino e humor 4; 6 dias sem treino e humor 2.
		for (int i = 1; i <= 12; i++) {
			LocalDate day = today.minusDays(i);
			call(token, post("/api/journal/entries"), """
					{"date":"%s","kind":"DAILY","content":"dia %d","mood":%d,"energy":3}""".formatted(day, i, i <= 6 ? 4 : 2))
				.andExpect(status().isCreated());
			if (i <= 6) {
				call(token, post("/api/health/workouts"), """
						{"date":"%s","kind":"WALK","minutes":30}""".formatted(day)).andExpect(status().isCreated());
			}
		}
		call(token, get("/api/reports/patterns?days=30"))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.found[?(@.key=='mood_workout')].withCondition.days").value(6))
			.andExpect(jsonPath("$.found[?(@.key=='mood_workout')].withCondition.average").value(4.0))
			.andExpect(jsonPath("$.found[?(@.key=='mood_workout')].withoutCondition.average").value(2.0))
			.andExpect(jsonPath("$.found[?(@.key=='mood_workout')].difference").value(2.0))
			// Sem registros de sono: o padrão de sono fica como amostra insuficiente, não como zero.
			.andExpect(jsonPath("$.found[?(@.key=='mood_sleep')]", hasSize(0)))
			.andExpect(jsonPath("$.insufficient[0]").value(org.hamcrest.Matchers.containsString("Humor depois de dormir")))
			.andExpect(jsonPath("$.note").value(org.hamcrest.Matchers.containsString("não relações de causa")));
	}
}
