package br.com.chg.assistente.reviews;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.TemporalAdjusters;

import org.junit.jupiter.api.Test;

import br.com.chg.assistente.support.ApiTest;

class ReviewIntegrationTest extends ApiTest {

	private final LocalDate today = LocalDate.now(ZoneId.of("America/Sao_Paulo"));

	@Test
	void weeklyReviewCountsOnlyWhatWasRecorded() throws Exception {
		String token = register();
		LocalDate monday = today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));

		call(token, get("/api/reviews?period=WEEK")).andExpect(status().isOk())
			.andExpect(jsonPath("$.from").value(monday.toString()))
			.andExpect(jsonPath("$.to").value(monday.plusDays(6).toString()))
			.andExpect(jsonPath("$.inProgress").value(true))
			.andExpect(jsonPath("$.tasks.completed").value(0))
			.andExpect(jsonPath("$.health.avgSleepHours").doesNotExist())
			.andExpect(jsonPath("$.mood.avgMood").doesNotExist())
			.andExpect(jsonPath("$.money.incomeMonthTotal").doesNotExist());

		String task = read(call(token, post("/api/tasks"), "{\"title\":\"Entregar trabalho\"}"), "$.id");
		call(token, post("/api/tasks/" + task + "/complete")).andExpect(status().isOk());
		call(token, post("/api/tasks"), "{\"title\":\"Atrasada\",\"dueDate\":\"%s\"}".formatted(today.minusDays(3)))
			.andExpect(status().isCreated());
		call(token, post("/api/health/workouts"), "{\"kind\":\"WALK\",\"minutes\":30}").andExpect(status().isCreated());
		call(token, post("/api/journal/entries"), "{\"kind\":\"DAILY\",\"content\":\"ok\",\"mood\":4,\"energy\":2}")
			.andExpect(status().isCreated());
		call(token, post("/api/finance/transactions"), """
				{"kind":"EXPENSE","description":"Mercado","amount":100,"dueDate":"%s","paidAmount":90,"paidDate":"%s"}"""
			.formatted(today, today)).andExpect(status().isCreated());

		call(token, get("/api/reviews?period=WEEK&date=" + today)).andExpect(status().isOk())
			.andExpect(jsonPath("$.tasks.completed").value(1))
			.andExpect(jsonPath("$.tasks.completedTitles[0]").value("Entregar trabalho"))
			.andExpect(jsonPath("$.tasks.overdueNow").value(1))
			.andExpect(jsonPath("$.health.workouts").value(1))
			.andExpect(jsonPath("$.health.workoutMinutes").value(30))
			.andExpect(jsonPath("$.mood.entries").value(1))
			.andExpect(jsonPath("$.mood.avgMood").value(4.0))
			.andExpect(jsonPath("$.money.expensesPaid").value(90))
			.andExpect(jsonPath("$.previous.tasksCompleted").value(0))
			.andExpect(jsonPath("$.attention[0]").value("1 tarefa atrasada agora."));

		call(token, get("/api/reviews?period=MONTH")).andExpect(status().isOk())
			.andExpect(jsonPath("$.from").value(today.withDayOfMonth(1).toString()))
			.andExpect(jsonPath("$.money.expensesMonthTotal").value(90))
			.andExpect(jsonPath("$.money.expensesPaid").value(90));

		call(token, get("/api/reviews?period=WEEK&date=" + today.plusDays(8))).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.code").value("FUTURE_PERIOD"));
		call(token, get("/api/reviews?period=YEAR")).andExpect(status().isBadRequest());
	}
}
