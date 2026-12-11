package br.com.chg.assistente.finance;

import java.util.Map;
import java.util.UUID;

import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

import br.com.chg.assistente.shared.privacy.PersonalDataExporter;
import br.com.chg.assistente.users.UserService;

@Component
@Order(20)
class FinanceDataExporter implements PersonalDataExporter {

	private final CategoryService categories;
	private final TransactionRepository transactions;
	private final BudgetRepository budgets;
	private final DebtService debts;
	private final SavingsService savings;
	private final UserService users;

	FinanceDataExporter(CategoryService categories, TransactionRepository transactions, BudgetRepository budgets,
			DebtService debts, SavingsService savings, UserService users) {
		this.categories = categories;
		this.transactions = transactions;
		this.budgets = budgets;
		this.debts = debts;
		this.savings = savings;
		this.users = users;
	}

	@Override
	public String section() {
		return "finance";
	}

	@Override
	public Object export(UUID userId) {
		var cats = categories.byId(userId);
		var today = users.today(userId);
		return Map.of("categories", categories.list(userId), "transactions",
				transactions.findByUserIdOrderByDueDateAsc(userId)
					.stream()
					.map(t -> TransactionService.toResponse(t, cats, today))
					.toList(),
				"budgets",
				budgets.findByUserId(userId)
					.stream()
					.map(b -> Map.of("categoryId", b.categoryId(), "month", b.month(), "limit", b.getLimitAmount()))
					.toList(),
				"debts", debts.list(userId), "savings", savings.list(userId));
	}
}
