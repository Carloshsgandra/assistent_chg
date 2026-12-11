package br.com.chg.assistente.finance;

import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import br.com.chg.assistente.dashboard.AlertSource;
import br.com.chg.assistente.dashboard.DashboardResponse.Alert;

/** Contas vencidas, contas que vencem em até 3 dias e categorias acima do limite do mês. */
@Component
@Order(10)
class FinanceAlerts implements AlertSource {

	static final int DUE_SOON_DAYS = 3;

	private final TransactionRepository transactions;
	private final FinanceSummaryService summary;

	FinanceAlerts(TransactionRepository transactions, FinanceSummaryService summary) {
		this.transactions = transactions;
		this.summary = summary;
	}

	@Override
	@Transactional(readOnly = true)
	public List<Alert> alerts(UUID userId, LocalDate today) {
		List<Alert> alerts = new ArrayList<>();
		List<Transaction> pending = transactions.findPendingUntil(userId, today.plusDays(DUE_SOON_DAYS))
			.stream()
			.filter(t -> t.getKind() == FinKind.EXPENSE)
			.toList();
		long overdue = pending.stream().filter(t -> t.getDueDate().isBefore(today)).count();
		long soon = pending.size() - overdue;
		if (overdue > 0) {
			alerts.add(new Alert("BILLS_OVERDUE", "WARNING",
					(overdue == 1 ? "1 conta venceu" : overdue + " contas venceram")
							+ " sem pagamento registrado. Pague ou atualize o lançamento.",
					"/financas?aba=lancamentos"));
		}
		if (soon > 0) {
			alerts.add(new Alert("BILLS_DUE_SOON", "INFO",
					(soon == 1 ? "1 conta vence" : soon + " contas vencem") + " nos próximos " + DUE_SOON_DAYS
							+ " dias.",
					"/financas"));
		}
		var over = summary.summary(userId, YearMonth.from(today))
			.byCategory()
			.stream()
			.filter(FinanceDtos.CategorySpend::over)
			.toList();
		if (!over.isEmpty()) {
			alerts.add(new Alert("BUDGET_EXCEEDED", "WARNING",
					(over.size() == 1 ? "A categoria " + over.getFirst().name() + " passou"
							: over.size() + " categorias passaram")
							+ " do limite do mês (considerando o previsto).",
					"/financas"));
		}
		return alerts;
	}
}
