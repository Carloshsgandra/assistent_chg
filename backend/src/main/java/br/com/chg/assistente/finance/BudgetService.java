package br.com.chg.assistente.finance;

import java.math.BigDecimal;
import java.time.YearMonth;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import br.com.chg.assistente.finance.FinanceDtos.BudgetLimit;
import br.com.chg.assistente.finance.FinanceDtos.BudgetRequest;
import br.com.chg.assistente.shared.web.ApiException;

@Service
public class BudgetService {

	private final BudgetRepository budgets;
	private final CategoryService categories;

	BudgetService(BudgetRepository budgets, CategoryService categories) {
		this.budgets = budgets;
		this.categories = categories;
	}

	@Transactional(readOnly = true)
	public List<BudgetLimit> get(UUID userId, YearMonth month) {
		return budgets.findMonth(userId, month.atDay(1))
			.stream()
			.map(b -> new BudgetLimit(b.categoryId(), b.getLimitAmount()))
			.toList();
	}

	/** Substitui todos os limites do mês. Só categorias de despesa do próprio usuário. */
	@Transactional
	public List<BudgetLimit> replace(UUID userId, YearMonth month, BudgetRequest request) {
		Set<UUID> seen = new HashSet<>();
		for (BudgetLimit l : request.limits()) {
			if (!seen.add(l.categoryId())) {
				throw ApiException.badRequest("DUPLICATE_CATEGORY", "Cada categoria pode ter só um limite.");
			}
			Category c = categories.require(userId, l.categoryId());
			if (c.getKind() != FinKind.EXPENSE) {
				throw ApiException.badRequest("CATEGORY_KIND", "Limites valem só para categorias de despesa.");
			}
		}
		budgets.deleteMonth(userId, month.atDay(1));
		budgets.flush();
		request.limits()
			.forEach(l -> budgets.save(new Budget(userId, l.categoryId(), month.atDay(1), l.amount())));
		return get(userId, month);
	}

	/** Copia os limites do mês anterior (quando o mês atual ainda não tem nenhum). */
	@Transactional
	public List<BudgetLimit> copyPrevious(UUID userId, YearMonth month) {
		if (!budgets.findMonth(userId, month.atDay(1)).isEmpty()) {
			throw ApiException.conflict("BUDGET_EXISTS", "Este mês já tem limites definidos.");
		}
		List<Budget> previous = budgets.findMonth(userId, month.minusMonths(1).atDay(1));
		if (previous.isEmpty()) {
			throw ApiException.conflict("NOTHING_TO_COPY", "O mês anterior não tem limites.");
		}
		previous.forEach(b -> budgets.save(new Budget(userId, b.categoryId(), month.atDay(1), b.getLimitAmount())));
		return get(userId, month);
	}

	Map<UUID, BigDecimal> limits(UUID userId, YearMonth month) {
		return budgets.findMonth(userId, month.atDay(1))
			.stream()
			.collect(Collectors.toMap(Budget::categoryId, Budget::getLimitAmount));
	}
}
