package br.com.chg.assistente.finance;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;

import org.junit.jupiter.api.Test;

import br.com.chg.assistente.support.ApiTest;

class FinanceIntegrationTest extends ApiTest {

	private final LocalDate today = LocalDate.now(ZoneId.of("America/Sao_Paulo"));
	private final YearMonth month = YearMonth.from(today);

	private String category(String token, String name, String kind) throws Exception {
		return read(call(token, post("/api/finance/categories"), """
				{"name":"%s","kind":"%s"}""".formatted(name, kind)).andExpect(status().isCreated()), "$.id");
	}

	private String transaction(String token, String json) throws Exception {
		return read(call(token, post("/api/finance/transactions"), json).andExpect(status().isCreated()), "$.id");
	}

	@Test
	void plannedVersusPaidAndBudgets() throws Exception {
		String token = register();
		String food = category(token, "Alimentação", "EXPENSE");
		String salary = category(token, "Salário", "INCOME");
		call(token, post("/api/finance/categories"), "{\"name\":\"alimentação\",\"kind\":\"EXPENSE\"}")
			.andExpect(status().isConflict())
			.andExpect(jsonPath("$.code").value("CATEGORY_EXISTS"));

		transaction(token, """
				{"kind":"INCOME","description":"Salário","amount":3000,"dueDate":"%s","categoryId":"%s",
				 "paidAmount":3000,"paidDate":"%s"}""".formatted(month.atDay(1), salary, month.atDay(1)));
		String market = transaction(token, """
				{"kind":"EXPENSE","description":"Mercado","amount":400.50,"dueDate":"%s","categoryId":"%s"}"""
			.formatted(month.atDay(1), food));
		// Categoria de receita não pode ser usada em despesa
		call(token, post("/api/finance/transactions"), """
				{"kind":"EXPENSE","description":"X","amount":10,"dueDate":"%s","categoryId":"%s"}"""
			.formatted(today, salary)).andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("CATEGORY_KIND"));

		call(token, get("/api/finance/summary")).andExpect(status().isOk())
			.andExpect(jsonPath("$.income.realized").value(3000))
			.andExpect(jsonPath("$.expense.pending").value(400.50))
			.andExpect(jsonPath("$.expense.realized").value(0))
			.andExpect(jsonPath("$.balanceRealized").value(3000))
			.andExpect(jsonPath("$.balanceProjected").value(2599.50));

		// Pago por valor diferente do previsto
		call(token, post("/api/finance/transactions/" + market + "/pay"), "{\"amount\":420}")
			.andExpect(jsonPath("$.status").value("PAID"))
			.andExpect(jsonPath("$.paidAmount").value(420))
			.andExpect(jsonPath("$.amount").value(400.50));
		call(token, post("/api/finance/transactions/" + market + "/pay"), "{\"date\":\"" + today.plusDays(1) + "\"}")
			.andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.code").value("FUTURE_DATE"));

		call(token, put("/api/finance/budgets/" + month), """
				{"limits":[{"categoryId":"%s","amount":400}]}""".formatted(food)).andExpect(status().isOk());
		call(token, put("/api/finance/budgets/" + month), """
				{"limits":[{"categoryId":"%s","amount":400}]}""".formatted(salary))
			.andExpect(status().isBadRequest());
		call(token, get("/api/finance/summary").param("month", month.toString()))
			.andExpect(jsonPath("$.byCategory[0].name").value("Alimentação"))
			.andExpect(jsonPath("$.byCategory[0].over").value(true))
			.andExpect(jsonPath("$.byCategory[0].percent").value(105))
			.andExpect(jsonPath("$.expense.realized").value(420));

		call(token, post("/api/finance/transactions/" + market + "/unpay"))
			.andExpect(jsonPath("$.paidDate").doesNotExist());
		call(token, get("/api/finance/transactions").param("status", "PAID")).andExpect(jsonPath("$.length()").value(1));
	}

	@Test
	void copyFixedExpensesToNextMonthOnce() throws Exception {
		String token = register();
		YearMonth previous = month.minusMonths(1);
		transaction(token, """
				{"kind":"EXPENSE","description":"Aluguel","amount":1200,"dueDate":"%s","fixed":true}"""
			.formatted(previous.atDay(Math.min(31, previous.lengthOfMonth()))));
		transaction(token, """
				{"kind":"EXPENSE","description":"Cinema","amount":50,"dueDate":"%s"}""".formatted(previous.atDay(3)));
		call(token, get("/api/finance/summary")).andExpect(jsonPath("$.hasFixedToCopy").value(true));

		call(token, post("/api/finance/months/" + month + "/copy-fixed")).andExpect(status().isOk())
			.andExpect(jsonPath("$.length()").value(1))
			.andExpect(jsonPath("$[0].description").value("Aluguel"))
			.andExpect(jsonPath("$[0].dueDate").value(month.atDay(Math.min(previous.lengthOfMonth(), month.lengthOfMonth())).toString()))
			.andExpect(jsonPath("$[0].paidDate").doesNotExist());
		call(token, post("/api/finance/months/" + month + "/copy-fixed")).andExpect(status().isConflict());
		call(token, get("/api/finance/summary")).andExpect(jsonPath("$.hasFixedToCopy").value(false))
			.andExpect(jsonPath("$.history.length()").value(6))
			.andExpect(jsonPath("$.history[4].expense").value(1250))
			.andExpect(jsonPath("$.expenseChangePercent").value(-4));
	}

	@Test
	void debtPaymentsCreateExpensesAndReduceBalance() throws Exception {
		String token = register();
		String debt = read(call(token, post("/api/finance/debts"), """
				{"creditor":"Cartão","originalAmount":1000,"monthlyInterestRate":5,"minimumPayment":100}""")
			.andExpect(status().isCreated())
			.andExpect(jsonPath("$.monthsToPayOff").value(15)), "$.id");
		call(token, post("/api/finance/debts/" + debt + "/payments"), "{\"amount\":250}")
			.andExpect(jsonPath("$.balance").value(750))
			.andExpect(jsonPath("$.paidPercent").value(25))
			.andExpect(jsonPath("$.payments.length()").value(1));
		call(token, get("/api/finance/transactions"))
			.andExpect(jsonPath("$[0].description").value("Pagamento: Cartão"))
			.andExpect(jsonPath("$[0].status").value("PAID"));
		call(token, get("/api/finance/summary")).andExpect(jsonPath("$.debtBalance").value(750));
	}

	@Test
	void savingsBoxesTrackBalanceAndSuggestMonthlyAmount() throws Exception {
		String token = register();
		LocalDate target = month.plusMonths(9).atEndOfMonth();
		String box = read(call(token, post("/api/finance/savings"), """
				{"name":"Reserva","kind":"EMERGENCY","targetAmount":7000,"targetDate":"%s"}""".formatted(target))
			.andExpect(status().isCreated())
			.andExpect(jsonPath("$.monthsLeft").value(10))
			.andExpect(jsonPath("$.suggestedMonthly").value(700)), "$.id");
		call(token, post("/api/finance/savings/" + box + "/moves"), "{\"amount\":1000}")
			.andExpect(jsonPath("$.balance").value(1000))
			.andExpect(jsonPath("$.progress").value(14))
			.andExpect(jsonPath("$.suggestedMonthly").value(600));
		call(token, post("/api/finance/savings/" + box + "/moves"), "{\"amount\":-1500}")
			.andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.code").value("INSUFFICIENT_BALANCE"));
		String move = read(call(token, post("/api/finance/savings/" + box + "/moves"), "{\"amount\":-200,\"note\":\"Emergência\"}")
			.andExpect(jsonPath("$.balance").value(800)), "$.moves[0].id");
		call(token, delete("/api/finance/savings/" + box + "/moves/" + move)).andExpect(jsonPath("$.balance").value(1000));
		call(token, get("/api/finance/summary")).andExpect(jsonPath("$.savingsBalance").value(1000));
	}

	@Test
	void validationAndIsolation() throws Exception {
		String alice = register();
		String bob = register();
		call(alice, post("/api/finance/transactions"), "{\"kind\":\"EXPENSE\",\"description\":\"\",\"amount\":-1}")
			.andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.errors.description").exists())
			.andExpect(jsonPath("$.errors.amount").exists())
			.andExpect(jsonPath("$.errors.dueDate").exists());
		String id = transaction(alice, """
				{"kind":"EXPENSE","description":"Luz","amount":150,"dueDate":"%s"}""".formatted(today));
		call(bob, delete("/api/finance/transactions/" + id)).andExpect(status().isNotFound());
		call(bob, get("/api/finance/transactions")).andExpect(jsonPath("$.length()").value(0));
		String cat = category(alice, "Casa", "EXPENSE");
		call(bob, post("/api/finance/transactions"), """
				{"kind":"EXPENSE","description":"X","amount":1,"dueDate":"%s","categoryId":"%s"}""".formatted(today, cat))
			.andExpect(status().isBadRequest());
		call(alice, post("/api/finance/categories/defaults")).andExpect(status().isConflict());
		call(bob, post("/api/finance/categories/defaults")).andExpect(status().isCreated())
			.andExpect(jsonPath("$.length()").value(13));
		call(alice, get("/api/users/me/export")).andExpect(jsonPath("$.finance.transactions.length()").value(1));
	}
}
