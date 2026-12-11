package br.com.chg.assistente.decisions;

import static org.hamcrest.Matchers.hasItem;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.UUID;

import org.junit.jupiter.api.Test;

import br.com.chg.assistente.support.ApiTest;

class DecisionsIntegrationTest extends ApiTest {

	private final LocalDate today = LocalDate.now(ZoneId.of("America/Sao_Paulo"));

	@Test
	void lifecycleFromOpenToReviewedKeepsFactsApartFromLessons() throws Exception {
		String token = register();
		String id = read(call(token, post("/api/decisions"), """
				{"title":"Trocar de emprego?","context":"Proposta com +20%","alternatives":"Ficar; aceitar","status":"OPEN"}""")
			.andExpect(status().isCreated()).andExpect(jsonPath("$.decidedOn").doesNotExist()), "$.id");
		call(token, put("/api/decisions/" + id), """
				{"title":"Trocar de emprego?","status":"OPEN","outcome":"x"}""")
			.andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("OUTCOME_BEFORE_DECISION"));
		call(token, put("/api/decisions/" + id), """
				{"title":"Trocar de emprego?","status":"DECIDED"}""")
			.andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("DECISION_REQUIRED"));
		call(token, put("/api/decisions/" + id), """
				{"title":"Trocar de emprego?","status":"DECIDED","decision":"Aceitar","decidedOn":"%s","reviewDate":"%s"}"""
			.formatted(today, today.minusDays(1))).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.code").value("REVIEW_BEFORE_DECISION"));
		call(token, put("/api/decisions/" + id), """
				{"title":"Trocar de emprego?","status":"DECIDED","decision":"Aceitar","justification":"Crescimento",
				 "decidedOn":"%s","reviewDate":"%s"}""".formatted(today.minusDays(90), today))
			.andExpect(status().isOk()).andExpect(jsonPath("$.reviewDue").value(true));

		call(token, get("/api/dashboard")).andExpect(jsonPath("$.alerts[*].code", hasItem("DECISIONS_TO_REVIEW")));

		call(token, put("/api/decisions/" + id), """
				{"title":"Trocar de emprego?","status":"REVIEWED","decision":"Aceitar","decidedOn":"%s"}"""
			.formatted(today.minusDays(90))).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.code").value("OUTCOME_REQUIRED"));
		call(token, put("/api/decisions/" + id), """
				{"title":"Trocar de emprego?","status":"REVIEWED","decision":"Aceitar","decidedOn":"%s",
				 "outcome":"Salário subiu 20%%; jornada aumentou 1h/dia.","lessons":"Pesar tempo, não só salário."}"""
			.formatted(today.minusDays(90))).andExpect(status().isOk())
			.andExpect(jsonPath("$.reviewDue").value(false))
			.andExpect(jsonPath("$.outcome").value("Salário subiu 20%; jornada aumentou 1h/dia."))
			.andExpect(jsonPath("$.lessons").value("Pesar tempo, não só salário."));

		call(token, post("/api/decisions"), """
				{"title":"X","status":"OPEN","goalId":"%s"}""".formatted(UUID.randomUUID()))
			.andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("GOAL_NOT_FOUND"));
		String other = register();
		call(other, delete("/api/decisions/" + id)).andExpect(status().isNotFound());
		call(token, get("/api/users/me/export")).andExpect(jsonPath("$.decisions.decisions[0].title").value("Trocar de emprego?"));
	}

	@Test
	void financeAndStudyAlertsReachTheDashboard() throws Exception {
		String token = register();
		call(token, post("/api/finance/transactions"), """
				{"kind":"EXPENSE","description":"Luz","amount":120,"dueDate":"%s"}""".formatted(today.minusDays(1)))
			.andExpect(status().isCreated());
		call(token, post("/api/finance/transactions"), """
				{"kind":"EXPENSE","description":"Internet","amount":100,"dueDate":"%s"}""".formatted(today.plusDays(2)))
			.andExpect(status().isCreated());
		String subject = read(call(token, post("/api/studies/subjects"), "{\"name\":\"Cálculo\",\"kind\":\"COLLEGE\"}"), "$.id");
		call(token, post("/api/studies/assessments"), """
				{"subjectId":"%s","kind":"EXAM","title":"P1","dueDate":"%s"}""".formatted(subject, today.plusDays(1)))
			.andExpect(status().isCreated());

		call(token, get("/api/dashboard")).andExpect(status().isOk())
			.andExpect(jsonPath("$.alerts[*].code", hasItem("BILLS_OVERDUE")))
			.andExpect(jsonPath("$.alerts[*].code", hasItem("BILLS_DUE_SOON")))
			.andExpect(jsonPath("$.alerts[*].code", hasItem("ASSESSMENTS_SOON")));
	}
}
