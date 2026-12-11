package br.com.chg.assistente.finance;

import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;

import org.junit.jupiter.api.Test;

import br.com.chg.assistente.support.ApiTest;

class CsvImportIntegrationTest extends ApiTest {

	private final LocalDate today = LocalDate.now(ZoneId.of("America/Sao_Paulo"));
	private final DateTimeFormatter br = DateTimeFormatter.ofPattern("dd/MM/yyyy");

	private String json(String s) {
		return "\"" + s.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", "\\n") + "\"";
	}

	@Test
	void previewWritesNothingAndImportSkipsDuplicates() throws Exception {
		String token = register();
		String category = read(call(token, post("/api/finance/categories"), """
				{"name":"Mercado","kind":"EXPENSE"}""").andExpect(status().isCreated()), "$.id");
		// Já existe um pagamento igual a uma linha do extrato.
		call(token, post("/api/finance/transactions"), """
				{"kind":"EXPENSE","description":"Padaria","amount":12.50,"dueDate":"%s","paidAmount":12.50,"paidDate":"%s"}"""
			.formatted(today, today)).andExpect(status().isCreated());

		String csv = "Data;Descrição;Valor\n" + today.format(br) + ";Padaria;-12,50\n" + today.format(br)
				+ ";Supermercado;-230,10\n" + today.format(br) + ";Salário;3.000,00\n"
				+ today.plusDays(2).format(br) + ";Futuro;-1,00\nxx;Ruim;1\n";

		call(token, post("/api/finance/import/preview"), "{\"content\":" + json(csv) + "}")
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.rows", hasSize(5)))
			.andExpect(jsonPath("$.valid").value(2))
			.andExpect(jsonPath("$.duplicates").value(1))
			.andExpect(jsonPath("$.invalid").value(2))
			.andExpect(jsonPath("$.rows[0].duplicate").value(true))
			.andExpect(jsonPath("$.rows[1].kind").value("EXPENSE"))
			.andExpect(jsonPath("$.rows[1].amount").value(230.10))
			.andExpect(jsonPath("$.rows[2].kind").value("INCOME"))
			.andExpect(jsonPath("$.rows[3].error").value(org.hamcrest.Matchers.containsString("futura")));
		YearMonth month = YearMonth.from(today);
		call(token, get("/api/finance/transactions?month=" + month)).andExpect(jsonPath("$", hasSize(1)));

		call(token, post("/api/finance/import"), """
				{"expenseCategoryId":"%s","rows":[
				 {"date":"%s","description":"Padaria","amount":12.50,"kind":"EXPENSE"},
				 {"date":"%s","description":"Supermercado","amount":230.10,"kind":"EXPENSE"},
				 {"date":"%s","description":"Salário","amount":3000.00,"kind":"INCOME"}]}"""
			.formatted(category, today, today, today))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.created").value(2))
			.andExpect(jsonPath("$.skippedDuplicates").value(1));

		call(token, get("/api/finance/transactions?month=" + month + "&status=PAID"))
			.andExpect(jsonPath("$", hasSize(3)))
			.andExpect(jsonPath("$[?(@.description=='Supermercado')].categoryName").value("Mercado"))
			.andExpect(jsonPath("$[?(@.description=='Supermercado')].paidAmount").value(230.10));

		// Reimportar o mesmo arquivo não duplica nada.
		call(token, post("/api/finance/import/preview"), "{\"content\":" + json(csv) + "}")
			.andExpect(jsonPath("$.duplicates").value(3))
			.andExpect(jsonPath("$.valid").value(0));
	}

	@Test
	void invertsSignForCardStatementsAndValidatesInput() throws Exception {
		String token = register();
		String csv = "date,title,amount\n" + today + ",Restaurante,45.00\n" + today + ",Pagamento recebido,-45.00\n";
		call(token, post("/api/finance/import/preview"), "{\"content\":" + json(csv) + ",\"positiveIsExpense\":true}")
			.andExpect(jsonPath("$.rows[0].kind").value("EXPENSE"))
			.andExpect(jsonPath("$.rows[1].kind").value("INCOME"));

		call(token, post("/api/finance/import/preview"), "{\"content\":\"a;b\\n1;2\"}")
			.andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.code").value("CSV_UNREADABLE"));
		call(token, post("/api/finance/import"), "{\"rows\":[]}").andExpect(status().isBadRequest());
		call(token, post("/api/finance/import"), """
				{"rows":[{"date":"%s","description":"X","amount":1,"kind":"EXPENSE"}]}""".formatted(today.plusDays(3)))
			.andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.code").value("FUTURE_DATE"));
		// Categoria de receita não serve para despesa.
		String income = read(call(token, post("/api/finance/categories"), """
				{"name":"Salário","kind":"INCOME"}""").andExpect(status().isCreated()), "$.id");
		call(token, post("/api/finance/import"), """
				{"expenseCategoryId":"%s","rows":[{"date":"%s","description":"X","amount":1,"kind":"EXPENSE"}]}"""
			.formatted(income, today)).andExpect(status().isBadRequest());
		call(token, get("/api/finance/transactions?month=" + YearMonth.from(today))).andExpect(jsonPath("$", hasSize(0)));
	}
}
