package br.com.chg.assistente.career;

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

class CareerIntegrationTest extends ApiTest {

	private final LocalDate today = LocalDate.now(ZoneId.of("America/Sao_Paulo"));

	@Test
	void skillsKeepLevelHistoryAndGaps() throws Exception {
		String token = register();
		String spring = read(call(token, post("/api/career/skills"), """
				{"name":"Spring Boot","kind":"TECHNICAL","level":2,"targetLevel":4}""").andExpect(status().isCreated())
			.andExpect(jsonPath("$.history", hasSize(1))), "$.id");
		call(token, post("/api/career/skills"), """
				{"name":"Comunicação","kind":"BEHAVIORAL","level":3,"targetLevel":4}""").andExpect(status().isCreated());
		call(token, post("/api/career/skills"), """
				{"name":"spring boot","kind":"TECHNICAL","level":1,"targetLevel":2}""").andExpect(status().isConflict());
		call(token, post("/api/career/skills"), """
				{"name":"Git","kind":"TECHNICAL","level":6,"targetLevel":2}""").andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.errors.level").exists());

		// Só a nota muda: sem novo ponto. Nível muda: novo ponto.
		call(token, put("/api/career/skills/" + spring), """
				{"name":"Spring Boot","kind":"TECHNICAL","level":2,"targetLevel":4,"notes":"APIs REST"}""")
			.andExpect(jsonPath("$.history", hasSize(1)));
		call(token, put("/api/career/skills/" + spring), """
				{"name":"Spring Boot","kind":"TECHNICAL","level":3,"targetLevel":4}""")
			.andExpect(jsonPath("$.history", hasSize(2)))
			.andExpect(jsonPath("$.history[1].level").value(3))
			.andExpect(jsonPath("$.assessedOn").value(today.toString()));

		call(token, get("/api/career/overview")).andExpect(status().isOk())
			.andExpect(jsonPath("$.skills").value(2))
			.andExpect(jsonPath("$.skillsAtTarget").value(0))
			.andExpect(jsonPath("$.biggestGaps", hasSize(2)));
	}

	@Test
	void entriesPortfolioAndSalary() throws Exception {
		String token = register();
		call(token, post("/api/career/entries"), """
				{"kind":"PROJECT","title":"Assistente CG","status":"IN_PROGRESS","startDate":"%s",
				 "url":"https://github.com/exemplo/assistente","portfolio":true}""".formatted(today.minusMonths(1)))
			.andExpect(status().isCreated());
		String cert = read(call(token, post("/api/career/entries"), """
				{"kind":"CERTIFICATION","title":"Oracle Java SE","organization":"Oracle","status":"DONE",
				 "startDate":"%s","endDate":"%s"}""".formatted(today.minusMonths(3), today.minusMonths(2)))
			.andExpect(status().isCreated()), "$.id");
		call(token, post("/api/career/entries"), """
				{"kind":"COURSE","title":"X","status":"DONE","startDate":"%s","endDate":"%s"}"""
			.formatted(today, today.minusDays(1))).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.code").value("END_BEFORE_START"));
		call(token, get("/api/career/entries?kind=CERTIFICATION")).andExpect(jsonPath("$", hasSize(1)));

		call(token, post("/api/career/salaries"), """
				{"date":"%s","amount":3500,"kind":"ACTUAL"}""".formatted(today.minusMonths(6))).andExpect(status().isCreated());
		call(token, post("/api/career/salaries"), """
				{"date":"%s","amount":4200,"kind":"ACTUAL","note":"Promoção"}""".formatted(today.minusMonths(1)))
			.andExpect(status().isCreated());
		// Reajuste futuro não conta como salário atual
		call(token, post("/api/career/salaries"), """
				{"date":"%s","amount":5000,"kind":"ACTUAL"}""".formatted(today.plusMonths(2))).andExpect(status().isCreated());
		call(token, post("/api/career/salaries"), """
				{"date":"%s","amount":7000,"kind":"TARGET"}""".formatted(today)).andExpect(status().isCreated());
		call(token, post("/api/career/salaries"), """
				{"date":"%s","amount":-1,"kind":"ACTUAL"}""".formatted(today)).andExpect(status().isBadRequest());

		call(token, get("/api/career/overview")).andExpect(status().isOk())
			.andExpect(jsonPath("$.certifications").value(1))
			.andExpect(jsonPath("$.portfolioItems").value(1))
			.andExpect(jsonPath("$.inProgress[0].title").value("Assistente CG"))
			.andExpect(jsonPath("$.currentSalary.amount").value(4200))
			.andExpect(jsonPath("$.gapToTarget").value(2800));

		String other = register();
		call(other, delete("/api/career/entries/" + cert)).andExpect(status().isNotFound());
		call(other, get("/api/career/overview")).andExpect(jsonPath("$.currentSalary").doesNotExist());
		call(token, get("/api/users/me/export")).andExpect(jsonPath("$.career.salaries", hasSize(4)));
	}
}
