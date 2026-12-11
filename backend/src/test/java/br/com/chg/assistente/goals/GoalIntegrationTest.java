package br.com.chg.assistente.goals;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.mock.web.MockMultipartFile;

import br.com.chg.assistente.support.ApiTest;

class GoalIntegrationTest extends ApiTest {

	static final byte[] PNG = { (byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0 };

	private String createGoal(String token, String json) throws Exception {
		return read(call(token, post("/api/goals"), json).andExpect(status().isCreated()), "$.id");
	}

	@Test
	void goalWithoutPlanIsFlaggedUntilMilestonesOrTasksExist() throws Exception {
		String token = register();
		String id = createGoal(token, """
				{"title":"Conseguir vaga de dev júnior","category":"CAREER","targetYear":2027,"targetQuarter":2,
				 "motivation":"Independência financeira"}
				""");
		call(token, get("/api/goals/" + id)).andExpect(jsonPath("$.hasPlan").value(false))
			.andExpect(jsonPath("$.progressSource").value("NONE"))
			.andExpect(jsonPath("$.status").value("ACTIVE"));

		String withMilestone = call(token, post("/api/goals/" + id + "/milestones"), """
				{"title":"Portfólio com 3 projetos","dueDate":"2027-03-31"}
				""").andExpect(status().isCreated())
			.andExpect(jsonPath("$.hasPlan").value(true))
			.andExpect(jsonPath("$.progress").value(0))
			.andReturn().getResponse().getContentAsString();
		String milestoneId = com.jayway.jsonpath.JsonPath.read(withMilestone, "$.milestones[0].id");
		call(token, post("/api/goals/" + id + "/milestones"), "{\"title\":\"Currículo revisado\"}");

		call(token, put("/api/goals/" + id + "/milestones/" + milestoneId), """
				{"title":"Portfólio com 3 projetos","dueDate":"2027-03-31","done":true}
				""").andExpect(jsonPath("$.progress").value(50))
			.andExpect(jsonPath("$.progressSource").value("MILESTONES"))
			.andExpect(jsonPath("$.milestones[0].done").value(true));

		call(token, delete("/api/goals/" + id + "/milestones/" + milestoneId)).andExpect(jsonPath("$.milestones.length()").value(1));

		// Tarefa vinculada conta como plano e aparece no filtro por objetivo.
		String other = createGoal(token, "{\"title\":\"Inglês B2\",\"category\":\"EDUCATION\",\"targetYear\":2027}");
		call(token, post("/api/tasks"), "{\"title\":\"Aula de inglês\",\"goalId\":\"" + other + "\"}").andExpect(status().isCreated());
		call(token, get("/api/goals/" + other)).andExpect(jsonPath("$.hasPlan").value(true))
			.andExpect(jsonPath("$.openTasks").value(1));
		call(token, get("/api/tasks").param("goalId", other)).andExpect(jsonPath("$.length()").value(1));
	}

	@Test
	void metricProgress() throws Exception {
		String token = register();
		createGoal(token, """
				{"title":"Reserva de emergência","category":"MONEY","targetYear":2027,"metricUnit":"R$",
				 "metricStart":1000,"metricCurrent":4000,"metricTarget":11000}
				""");
		call(token, get("/api/goals").param("year", "2027")).andExpect(jsonPath("$[0].progress").value(30))
			.andExpect(jsonPath("$[0].progressSource").value("METRIC"));
		call(token, get("/api/goals").param("year", "2026")).andExpect(jsonPath("$.length()").value(0));
		call(token, post("/api/goals"), """
				{"title":"X","category":"MONEY","targetYear":2027,"metricCurrent":10}
				""").andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("METRIC_TARGET_REQUIRED"));
		call(token, post("/api/goals"), """
				{"title":"X","category":"MONEY","targetYear":2027,"deadline":"2028-01-10"}
				""").andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("DEADLINE_AFTER_YEAR"));
	}

	@Test
	void imageUploadValidatesContentAndIsPrivate() throws Exception {
		String alice = register();
		String bob = register();
		String id = createGoal(alice, "{\"title\":\"Viagem\",\"category\":\"EXPERIENCES\",\"targetYear\":2027}");

		var fake = new MockMultipartFile("file", "foto.png", "image/png", "<script>".getBytes());
		mvc.perform(multipart("/api/goals/" + id + "/image").file(fake).with(r -> {
			r.setMethod("PUT");
			return r;
		}).header(HttpHeaders.AUTHORIZATION, alice)).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.code").value("IMAGE_TYPE"));

		var png = new MockMultipartFile("file", "foto.png", "application/octet-stream", PNG);
		String imageId = com.jayway.jsonpath.JsonPath.read(mvc.perform(multipart("/api/goals/" + id + "/image").file(png).with(r -> {
			r.setMethod("PUT");
			return r;
		}).header(HttpHeaders.AUTHORIZATION, alice)).andExpect(status().isOk()).andReturn().getResponse().getContentAsString(),
				"$.imageId");

		call(alice, get("/api/images/" + imageId)).andExpect(status().isOk())
			.andExpect(content().contentType("image/png"))
			.andExpect(content().bytes(PNG));
		call(bob, get("/api/images/" + imageId)).andExpect(status().isNotFound());

		call(alice, delete("/api/goals/" + id + "/image")).andExpect(jsonPath("$.imageId").doesNotExist());
		call(alice, get("/api/images/" + imageId)).andExpect(status().isNotFound());
	}

	@Test
	void deleteGoalKeepsTasksButUnlinksThem() throws Exception {
		String token = register();
		String id = createGoal(token, "{\"title\":\"Correr 10 km\",\"category\":\"HEALTH\",\"targetYear\":2027}");
		String task = read(call(token, post("/api/tasks"), "{\"title\":\"Treino\",\"goalId\":\"" + id + "\"}"), "$.id");
		call(token, delete("/api/goals/" + id)).andExpect(status().isNoContent());
		String body = call(token, get("/api/tasks/" + task)).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
		assertThat(body).doesNotContain("goalId");
	}
}
