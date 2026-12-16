package br.com.chg.assistente.finance;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;

import br.com.chg.assistente.support.ApiTest;

class QuickEntryIntegrationTest extends ApiTest {

	private final LocalDate today = LocalDate.now(ZoneId.of("America/Sao_Paulo"));
	private final YearMonth month = YearMonth.from(today);

	private ResultActions quick(String key, String json) throws Exception {
		return mvc.perform(post("/api/quick/entries").header("X-Atalho-Key", key)
			.contentType(MediaType.APPLICATION_JSON)
			.content(json));
	}

	@Test
	void widgetKeyLaunchesOnceAndCanBeRevoked() throws Exception {
		String token = register();
		var created = call(token, post("/api/finance/shortcut-keys"), "{\"name\":\"iPhone\"}")
			.andExpect(status().isCreated());
		String key = read(created, "$.key");
		String id = read(created, "$.id");

		String entry = "{\"kind\":\"EXPENSE\",\"amount\":12.50,\"requestId\":\"abc\"}";
		quick(key, entry).andExpect(status().isCreated())
			.andExpect(jsonPath("$.description").value("Gasto"))
			.andExpect(jsonPath("$.duplicate").value(false))
			.andExpect(jsonPath("$.balance").value(-12.50));
		quick(key, entry).andExpect(status().isCreated()).andExpect(jsonPath("$.duplicate").value(true));
		quick(key, "{\"kind\":\"EXPENSE\",\"amount\":0}").andExpect(status().isBadRequest());

		mvc.perform(get("/api/quick/overview").header("X-Atalho-Key", key))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.spentToday").value(12.50));

		// A chave do widget não abre o resto da API.
		mvc.perform(get("/api/finance/transactions").header("X-Atalho-Key", key)).andExpect(status().isUnauthorized());
		mvc.perform(get("/api/quick/overview")).andExpect(status().isUnauthorized());

		call(register(), delete("/api/finance/shortcut-keys/" + id)).andExpect(status().isNotFound());
		call(token, delete("/api/finance/shortcut-keys/" + id)).andExpect(status().isNoContent());
		quick(key, entry).andExpect(status().isUnauthorized()).andExpect(jsonPath("$.code").value("INVALID_KEY"));
	}

	@Test
	void installmentsSplitCentsAndDeleteFollowing() throws Exception {
		String token = register();
		var created = call(token, post("/api/finance/transactions/installments"), """
				{"count":3,"transaction":{"kind":"EXPENSE","description":"TV","amount":100,"dueDate":"%s"}}"""
			.formatted(month.atDay(1)))
			.andExpect(status().isCreated())
			.andExpect(jsonPath("$[0].amount").value(33.34))
			.andExpect(jsonPath("$[1].amount").value(33.33))
			.andExpect(jsonPath("$[2].description").value("TV (3/3)"));
		String second = read(created, "$[1].id");

		call(token, delete("/api/finance/transactions/" + second + "?following=true"))
			.andExpect(status().isNoContent());
		call(token, get("/api/finance/transactions?month=" + month)).andExpect(jsonPath("$.length()").value(1));
		call(token, get("/api/finance/transactions?month=" + month.plusMonths(1)))
			.andExpect(jsonPath("$.length()").value(0));
	}

	@Test
	void bulkIsAllOrNothingAndPrivate() throws Exception {
		String token = register();
		String id = read(call(token, post("/api/finance/transactions"), """
				{"kind":"EXPENSE","description":"Luz","amount":80,"dueDate":"%s"}""".formatted(today))
			.andExpect(status().isCreated()), "$.id");
		String pay = "{\"ids\":[\"%s\"],\"action\":\"PAY\"}".formatted(id);

		call(register(), post("/api/finance/transactions/bulk"), pay).andExpect(status().isNotFound());
		call(token, post("/api/finance/transactions/bulk"), pay).andExpect(jsonPath("$.affected").value(1));
		call(token, post("/api/finance/transactions/bulk"), pay).andExpect(jsonPath("$.affected").value(0));
		call(token, post("/api/finance/transactions/bulk"), "{\"ids\":[],\"action\":\"DELETE\"}")
			.andExpect(status().isBadRequest());
		call(token, post("/api/finance/transactions/bulk"),
				"{\"ids\":[\"%s\"],\"action\":\"DELETE\"}".formatted(id))
			.andExpect(jsonPath("$.affected").value(1));
	}
}
