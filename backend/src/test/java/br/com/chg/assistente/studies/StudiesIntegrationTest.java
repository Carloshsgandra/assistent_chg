package br.com.chg.assistente.studies;

import static org.hamcrest.Matchers.hasItem;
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

class StudiesIntegrationTest extends ApiTest {

	private final LocalDate today = LocalDate.now(ZoneId.of("America/Sao_Paulo"));

	private String subject(String token, String json) throws Exception {
		return read(call(token, post("/api/studies/subjects"), json).andExpect(status().isCreated()), "$.id");
	}

	@Test
	void subjectsAssessmentsAndWeightedAverage() throws Exception {
		String token = register();
		String calc = subject(token, """
				{"name":"Cálculo I","kind":"COLLEGE","term":"2027.1","weeklyGoalMinutes":240}""");
		call(token, post("/api/studies/subjects"), "{\"name\":\"cálculo i\",\"kind\":\"COLLEGE\"}")
			.andExpect(status().isConflict())
			.andExpect(jsonPath("$.code").value("SUBJECT_EXISTS"));
		call(token, post("/api/studies/subjects"), "{\"name\":\"Java\",\"kind\":\"PROGRAMMING\",\"level\":3,\"targetLevel\":2}")
			.andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.code").value("TARGET_BELOW_LEVEL"));

		// P1: 7/10 peso 1; P2: 18/20 (=9) peso 2 → (7 + 18) / 3 = 8,3
		call(token, post("/api/studies/assessments"), """
				{"subjectId":"%s","kind":"EXAM","title":"P1","dueDate":"%s","weight":1,"grade":7,"maxGrade":10}"""
			.formatted(calc, today.minusDays(20))).andExpect(status().isCreated()).andExpect(jsonPath("$.done").value(true));
		call(token, post("/api/studies/assessments"), """
				{"subjectId":"%s","kind":"EXAM","title":"P2","dueDate":"%s","weight":2,"grade":18,"maxGrade":20}"""
			.formatted(calc, today.minusDays(5))).andExpect(status().isCreated());
		call(token, post("/api/studies/assessments"), """
				{"subjectId":"%s","kind":"ASSIGNMENT","title":"Lista 3","dueDate":"%s"}"""
			.formatted(calc, today.plusDays(3))).andExpect(status().isCreated());
		call(token, post("/api/studies/assessments"), """
				{"subjectId":"%s","kind":"EXAM","title":"X","dueDate":"%s","grade":11,"maxGrade":10}"""
			.formatted(calc, today)).andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("GRADE_ABOVE_MAX"));
		call(token, post("/api/studies/assessments"), """
				{"subjectId":"%s","kind":"EXAM","title":"X","dueDate":"%s","grade":5}"""
			.formatted(calc, today)).andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("MAX_GRADE_REQUIRED"));

		call(token, get("/api/studies/overview")).andExpect(status().isOk())
			.andExpect(jsonPath("$.subjects[0].average").value(8.3))
			.andExpect(jsonPath("$.subjects[0].nextAssessment.title").value("Lista 3"))
			.andExpect(jsonPath("$.upcoming", hasSize(1)))
			.andExpect(jsonPath("$.goalThisWeek").value(240));
	}

	@Test
	void sessionsCountTowardsWeekAndScheduleSpacedReviews() throws Exception {
		String token = register();
		String java = subject(token, "{\"name\":\"Java\",\"kind\":\"PROGRAMMING\",\"weeklyGoalMinutes\":300,\"level\":2,\"targetLevel\":4}");
		String session = read(call(token, post("/api/studies/sessions"), """
				{"subjectId":"%s","date":"%s","minutes":50,"kind":"STUDY","content":"Streams e coletores",
				 "scheduleReviews":true}""".formatted(java, today.minusDays(1))).andExpect(status().isCreated())
			.andExpect(jsonPath("$.pendingReviews").value(3)), "$.id");
		call(token, post("/api/studies/sessions"), """
				{"subjectId":"%s","date":"%s","minutes":30,"kind":"PRACTICE","content":"Exercícios"}"""
			.formatted(java, today.plusDays(1))).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.code").value("FUTURE_DATE"));

		// Revisão de 1 dia vence hoje; as de 7 e 30 dias ainda não aparecem
		String review = read(call(token, get("/api/studies/reviews")).andExpect(status().isOk())
			.andExpect(jsonPath("$", hasSize(1)))
			.andExpect(jsonPath("$[0].content").value("Streams e coletores"))
			.andExpect(jsonPath("$[0].overdue").value(false)), "$[0].id");
		call(token, post("/api/studies/reviews/" + review + "/complete")).andExpect(status().isNoContent());
		call(token, post("/api/studies/reviews/" + review + "/complete")).andExpect(status().isConflict());
		call(token, get("/api/studies/reviews")).andExpect(jsonPath("$", hasSize(0)));

		call(token, get("/api/studies/overview")).andExpect(status().isOk())
			.andExpect(jsonPath("$.subjects[0].minutesLast28Days").value(50))
			.andExpect(jsonPath("$.gaps[0].name").value("Java"))
			.andExpect(jsonPath("$.weeks", hasSize(8)));

		call(token, get("/api/studies/sessions")).andExpect(jsonPath("$[0].pendingReviews").value(2));
		call(token, delete("/api/studies/sessions/" + session)).andExpect(status().isNoContent());
		call(token, get("/api/studies/sessions")).andExpect(jsonPath("$", hasSize(0)));
	}

	@Test
	void programmingAreasMaterialsIsolationAndExport() throws Exception {
		String token = register();
		call(token, post("/api/studies/subjects/programming-areas")).andExpect(status().isCreated())
			.andExpect(jsonPath("$[*].name", hasItem("Spring Boot")))
			.andExpect(jsonPath("$", hasSize(SubjectService.PROGRAMMING_AREAS.size())));
		call(token, post("/api/studies/subjects/programming-areas")).andExpect(status().isConflict());
		String sql = read(call(token, get("/api/studies/subjects")), "$[?(@.name == 'SQL')].id").replaceAll("[\\[\\]\"]", "");

		String material = read(call(token, post("/api/studies/materials"), """
				{"subjectId":"%s","title":"Documentação PostgreSQL","url":"https://www.postgresql.org/docs/"}"""
			.formatted(sql)).andExpect(status().isCreated()), "$.id");
		call(token, post("/api/studies/materials"), """
				{"subjectId":"%s","title":"Link ruim","url":"javascript:alert(1)"}""".formatted(sql))
			.andExpect(status().isBadRequest());
		call(token, put("/api/studies/materials/" + material), """
				{"subjectId":"%s","title":"Docs PG 18"}""".formatted(sql)).andExpect(jsonPath("$.url").doesNotExist());

		String other = register();
		call(other, get("/api/studies/subjects")).andExpect(jsonPath("$", hasSize(0)));
		call(other, post("/api/studies/sessions"), """
				{"subjectId":"%s","minutes":10,"kind":"STUDY","content":"x"}""".formatted(sql))
			.andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("SUBJECT_NOT_FOUND"));
		call(other, delete("/api/studies/materials/" + material)).andExpect(status().isNotFound());

		call(token, get("/api/users/me/export")).andExpect(status().isOk())
			.andExpect(jsonPath("$.studies.materials[0].title").value("Docs PG 18"));
		call(token, delete("/api/studies/subjects/" + sql)).andExpect(status().isNoContent());
		call(token, get("/api/studies/materials")).andExpect(jsonPath("$", hasSize(0)));
	}
}
