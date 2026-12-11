package br.com.chg.assistente.finance;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Predicate;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import br.com.chg.assistente.finance.FinanceDtos.CategorySpend;
import br.com.chg.assistente.finance.FinanceDtos.DebtResponse;
import br.com.chg.assistente.finance.FinanceDtos.MonthPoint;
import br.com.chg.assistente.finance.FinanceDtos.Summary;
import br.com.chg.assistente.finance.FinanceDtos.Totals;
import br.com.chg.assistente.finance.FinanceDtos.TransactionResponse;
import br.com.chg.assistente.users.UserService;

/** Leitura agregada do mês: totais previstos × realizados, categorias × limites, histórico e contas a vencer. */
@Service
public class FinanceSummaryService {

	static final int HISTORY_MONTHS = 6;
	static final int UPCOMING_DAYS = 7;

	private final TransactionRepository transactions;
	private final TransactionService transactionService;
	private final CategoryService categories;
	private final BudgetService budgets;
	private final SavingsService savings;
	private final DebtService debts;
	private final UserService users;

	FinanceSummaryService(TransactionRepository transactions, TransactionService transactionService,
			CategoryService categories, BudgetService budgets, SavingsService savings, DebtService debts,
			UserService users) {
		this.transactions = transactions;
		this.transactionService = transactionService;
		this.categories = categories;
		this.budgets = budgets;
		this.savings = savings;
		this.debts = debts;
		this.users = users;
	}

	@Transactional(readOnly = true)
	public Summary summary(UUID userId, YearMonth requested) {
		LocalDate today = users.today(userId);
		YearMonth month = requested == null ? YearMonth.from(today) : requested;
		YearMonth first = month.minusMonths(HISTORY_MONTHS - 1L);
		List<Transaction> all = transactions.findByUserIdAndDueDateBetweenOrderByDueDateAscCreatedAtAsc(userId,
				first.atDay(1), month.atEndOfMonth());
		List<Transaction> current = all.stream().filter(inMonth(month)).toList();
		Map<UUID, Category> cats = categories.byId(userId);

		Totals income = totals(current, FinKind.INCOME);
		Totals expense = totals(current, FinKind.EXPENSE);
		List<Transaction> expenses = current.stream().filter(t -> t.getKind() == FinKind.EXPENSE).toList();
		BigDecimal fixed = sum(expenses.stream().filter(Transaction::isFixed).toList());
		BigDecimal variable = sum(expenses.stream().filter(t -> !t.isFixed()).toList());

		List<MonthPoint> history = new ArrayList<>();
		for (YearMonth m = first; !m.isAfter(month); m = m.plusMonths(1)) {
			List<Transaction> ofMonth = all.stream().filter(inMonth(m)).toList();
			history.add(new MonthPoint(m, totals(ofMonth, FinKind.INCOME).total(),
					totals(ofMonth, FinKind.EXPENSE).total()));
		}
		BigDecimal previousExpense = history.size() > 1 ? history.get(history.size() - 2).expense() : BigDecimal.ZERO;
		Integer change = previousExpense.signum() == 0 ? null
				: expense.total()
					.subtract(previousExpense)
					.multiply(BigDecimal.valueOf(100))
					.divide(previousExpense, 0, RoundingMode.HALF_UP)
					.intValue();

		List<Transaction> pending = transactions.findPendingUntil(userId, today.plusDays(UPCOMING_DAYS));
		List<TransactionResponse> upcoming = pending.stream()
			.filter(t -> t.getKind() == FinKind.EXPENSE)
			.limit(20)
			.map(t -> TransactionService.toResponse(t, cats, today))
			.toList();
		int overdue = (int) pending.stream()
			.filter(t -> t.getKind() == FinKind.EXPENSE && t.getDueDate().isBefore(today))
			.count();

		BigDecimal debtBalance = debts.list(userId)
			.stream()
			.map(DebtResponse::balance)
			.reduce(BigDecimal.ZERO, BigDecimal::add);

		return new Summary(month, income, expense, income.realized().subtract(expense.realized()),
				income.total().subtract(expense.total()), fixed, variable,
				byCategory(expenses, cats, budgets.limits(userId, month)), history, change, upcoming, overdue,
				savings.totalBalance(userId), debtBalance, transactionService.hasFixedToCopy(userId, month));
	}

	private static List<CategorySpend> byCategory(List<Transaction> expenses, Map<UUID, Category> cats,
			Map<UUID, BigDecimal> limits) {
		List<CategorySpend> result = new ArrayList<>();
		cats.values()
			.stream()
			.filter(c -> c.getKind() == FinKind.EXPENSE)
			.forEach(c -> {
				List<Transaction> of = expenses.stream().filter(t -> c.getId().equals(t.getCategoryId())).toList();
				BigDecimal limit = limits.get(c.getId());
				if (of.isEmpty() && limit == null) {
					return;
				}
				result.add(spend(c.getId(), c.getName(), of, limit));
			});
		List<Transaction> uncategorized = expenses.stream()
			.filter(t -> t.getCategoryId() == null || !cats.containsKey(t.getCategoryId()))
			.toList();
		if (!uncategorized.isEmpty()) {
			result.add(spend(null, "Sem categoria", uncategorized, null));
		}
		result.sort(Comparator.comparing(CategorySpend::total).reversed());
		return result;
	}

	private static CategorySpend spend(UUID id, String name, List<Transaction> list, BigDecimal limit) {
		BigDecimal total = sum(list);
		BigDecimal realized = sum(list.stream().filter(Transaction::isPaid).toList());
		Integer percent = limit == null ? null
				: total.multiply(BigDecimal.valueOf(100)).divide(limit, 0, RoundingMode.HALF_UP).intValue();
		return new CategorySpend(id, name, total, realized, limit, percent, limit != null && total.compareTo(limit) > 0);
	}

	private static Totals totals(List<Transaction> list, FinKind kind) {
		List<Transaction> of = list.stream().filter(t -> t.getKind() == kind).toList();
		BigDecimal realized = of.stream()
			.filter(Transaction::isPaid)
			.map(Transaction::getPaidAmount)
			.reduce(BigDecimal.ZERO, BigDecimal::add);
		BigDecimal pending = of.stream()
			.filter(t -> !t.isPaid())
			.map(Transaction::getAmount)
			.reduce(BigDecimal.ZERO, BigDecimal::add);
		return new Totals(realized.add(pending), realized, pending);
	}

	private static BigDecimal sum(List<Transaction> list) {
		return list.stream().map(Transaction::effectiveAmount).reduce(BigDecimal.ZERO, BigDecimal::add);
	}

	private static Predicate<Transaction> inMonth(YearMonth m) {
		return t -> YearMonth.from(t.getDueDate()).equals(m);
	}
}
