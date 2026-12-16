package br.com.chg.assistente.finance;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.Optional;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import br.com.chg.assistente.finance.FinanceDtos.TransactionRequest;
import br.com.chg.assistente.finance.QuickDtos.QuickCategory;
import br.com.chg.assistente.finance.QuickDtos.QuickEntry;
import br.com.chg.assistente.finance.QuickDtos.QuickOverview;
import br.com.chg.assistente.finance.QuickDtos.QuickResult;
import br.com.chg.assistente.users.UserService;

@Service
public class QuickEntryService {

	private final TransactionRepository transactions;
	private final CategoryService categories;
	private final FinanceSummaryService summaries;
	private final UserService users;

	QuickEntryService(TransactionRepository transactions, CategoryService categories, FinanceSummaryService summaries,
			UserService users) {
		this.transactions = transactions;
		this.categories = categories;
		this.summaries = summaries;
		this.users = users;
	}

	/** Data até hoje entra como paga/recebida; data futura fica pendente. */
	@Transactional
	public QuickResult add(UUID userId, QuickEntry entry) {
		String ref = entry.requestId() == null || entry.requestId().isBlank() ? null : entry.requestId().trim();
		Optional<Transaction> existing = ref == null ? Optional.empty()
				: transactions.findByUserIdAndClientRef(userId, ref);
		if (existing.isPresent()) {
			return result(userId, existing.get(), true);
		}
		categories.requireCompatible(userId, entry.categoryId(), entry.kind());
		LocalDate today = users.today(userId);
		LocalDate date = entry.date() == null ? today : entry.date();
		String description = entry.description() == null ? "" : entry.description().trim();
		if (description.isEmpty()) {
			description = entry.categoryId() != null ? categories.byId(userId).get(entry.categoryId()).getName()
					: entry.kind() == FinKind.INCOME ? "Entrada" : "Gasto";
		}
		boolean paid = !date.isAfter(today);
		Transaction t = new Transaction(userId, new TransactionRequest(entry.kind(), description, entry.amount(), date,
				entry.categoryId(), false, null, null, paid ? date : null));
		t.setClientRef(ref);
		return result(userId, transactions.saveAndFlush(t), false);
	}

	@Transactional(readOnly = true)
	public QuickOverview overview(UUID userId) {
		LocalDate today = users.today(userId);
		var summary = summaries.summary(userId, YearMonth.from(today));
		BigDecimal spentToday = transactions.findByUserIdAndPaidDateBetween(userId, today, today)
			.stream()
			.filter(t -> t.getKind() == FinKind.EXPENSE)
			.map(Transaction::getPaidAmount)
			.reduce(BigDecimal.ZERO, BigDecimal::add);
		return new QuickOverview(summary.balanceRealized(), summary.balanceProjected(), summary.income().realized(),
				summary.expense().realized(), spentToday,
				categories.list(userId)
					.stream()
					.filter(c -> !c.archived())
					.map(c -> new QuickCategory(c.id(), c.name(), c.kind()))
					.toList());
	}

	private QuickResult result(UUID userId, Transaction t, boolean duplicate) {
		BigDecimal balance = summaries.summary(userId, YearMonth.from(users.today(userId))).balanceRealized();
		return new QuickResult(t.getDescription(), t.getAmount(), t.getKind(), duplicate, balance);
	}
}
