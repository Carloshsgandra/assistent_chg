package br.com.chg.assistente.health;

import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.TemporalAdjusters;

import org.junit.jupiter.api.Test;

import br.com.chg.assistente.support.ApiTest;

class HealthIntegrationTest extends ApiTest {

	private final LocalDate today = LocalDate.now(ZoneId.of("America/Sao_Paulo"));

	@Test
	void workoutsSleepAndWeeklyOverview() throws Exception {
		String token = register();
		call(token, get("/api/health/overview")).andExpect(status().isOk())
			.andExpect(jsonPath("$.settings.weeklyWorkoutTarget").doesNotExist())
			.andExpect(jsonPath("$.avgSleep7").doesNotExist())
			.andExpect(jsonPath("$.weeks", hasSize(8)));
		call(token, put("/api/health/settings"), "{\"weeklyWorkoutTarget\":3,\"sleepTargetHours\":7.5}")
			.andExpect(status().isOk());
		call(token, put("/api/health/settings"), "{\"weeklyWorkoutTarget\":20}").andExpect(status().isBadRequest());

		LocalDate monday = today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
		String w = read(call(token, post("/api/health/workouts"), """
				{"date":"%s","kind":"STRENGTH","minutes":45,"intensity":2}""".formatted(monday))
			.andExpect(status().isCreated()), "$.id");
		call(token, post("/api/health/workouts"), "{\"kind\":\"WALK\",\"minutes\":30}").andExpect(status().isCreated());
		call(token, post("/api/health/workouts"), """
				{"date":"%s","kind":"CARDIO","minutes":30}""".formatted(today.plusDays(1)))
			.andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("FUTURE_DATE"));
		call(token, post("/api/health/workouts"), "{\"kind\":\"CARDIO\",\"minutes\":0}").andExpect(status().isBadRequest());

		// Sono: uma noite por data; salvar de novo substitui
		call(token, put("/api/health/sleep"), "{\"date\":\"%s\",\"hours\":6}".formatted(today)).andExpect(status().isOk());
		call(token, put("/api/health/sleep"), "{\"date\":\"%s\",\"hours\":7,\"quality\":4}".formatted(today))
			.andExpect(jsonPath("$.hours").value(7));
		call(token, put("/api/health/sleep"), "{\"date\":\"%s\",\"hours\":8}".formatted(today.minusDays(1)))
			.andExpect(status().isOk());
		call(token, put("/api/health/sleep"), "{\"date\":\"%s\",\"hours\":25}".formatted(today))
			.andExpect(status().isBadRequest());

		call(token, get("/api/health/overview")).andExpect(status().isOk())
			.andExpect(jsonPath("$.workoutsThisWeek").value(2))
			.andExpect(jsonPath("$.minutesThisWeek").value(75))
			.andExpect(jsonPath("$.avgSleep7").value(7.5))
			.andExpect(jsonPath("$.nightsLogged7").value(2))
			.andExpect(jsonPath("$.settings.weeklyWorkoutTarget").value(3));

		String other = register();
		call(other, delete("/api/health/workouts/" + w)).andExpect(status().isNotFound());
		call(token, delete("/api/health/workouts/" + w)).andExpect(status().isNoContent());
		call(token, get("/api/users/me/export")).andExpect(jsonPath("$.health.sleep", hasSize(2)));
	}
}
