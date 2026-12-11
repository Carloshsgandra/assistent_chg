package br.com.chg.assistente.finance;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import br.com.chg.assistente.finance.FinanceDtos.TransactionRequest;
import br.com.chg.assistente.finance.ImportDtos.ImportRequest;
import br.com.chg.assistente.finance.ImportDtos.ImportResult;
import br.com.chg.assistente.finance.ImportDtos.ImportRow;
import br.com.chg.assistente.finance.ImportDtos.Preview;
import br.com.chg.assistente.finance.ImportDtos.PreviewRequest;
import br.com.chg.assistente.finance.ImportDtos.PreviewRow;
import br.com.chg.assistente.shared.web.ApiException;
import br.com.chg.assistente.users.UserService;

/**
 * Importação de extratos CSV em duas etapas: prévia (nada é gravado) e importação das linhas que o usuário
 * aprovou. Cada linha vira um lançamento já pago (valor e data efetivos), nunca previsto.
 */
@Service
public class CsvImportService {

	static final String NOTE = "Importado de extrato CSV.";

	private final TransactionRepository transactions;
	private final TransactionService service;
	private final UserService users;

	CsvImportService(TransactionRepository transactions, TransactionService service, UserService users) {
		this.transactions = transactions;
		this.service = service;
		this.users = users;
	}

	@Transactional(readOnly = true)
	public Preview preview(UUID userId, PreviewRequest request) {
		CsvStatementParser.Result parsed;
		try {
			parsed = CsvStatementParser.parse(request.content(), new CsvStatementParser.Mapping(
					orAuto(request.dateColumn()), orAuto(request.descriptionColumn()), orAuto(request.amountColumn())));
		}
		catch (IllegalArgumentException ex) {
			throw ApiException.badRequest("CSV_UNREADABLE", ex.getMessage());
		}
		LocalDate today = users.today(userId);
		List<CsvStatementParser.Row> ok = parsed.rows().stream().filter(r -> r.error() == null).toList();
		Set<String> existing = ok.isEmpty() ? Set.of()
				: existingKeys(userId, ok.stream().map(CsvStatementParser.Row::date).min(LocalDate::compareTo).get(),
						ok.stream().map(CsvStatementParser.Row::date).max(LocalDate::compareTo).get());
		List<PreviewRow> rows = new ArrayList<>();
		int valid = 0;
		int duplicates = 0;
		int invalid = 0;
		for (CsvStatementParser.Row r : parsed.rows()) {
			String error = r.error();
			if (error == null && r.date().isAfter(today)) {
				error = "Data futura: lançamentos importados são pagamentos já feitos.";
			}
			if (error != null) {
				invalid++;
				rows.add(new PreviewRow(r.line(), r.date(), r.description(), r.amount(), null, false, error));
				continue;
			}
			FinKind kind = (r.amount().signum() < 0) != request.positiveIsExpense() ? FinKind.EXPENSE : FinKind.INCOME;
			BigDecimal amount = r.amount().abs();
			boolean dup = existing.contains(key(kind, r.date(), amount, r.description()));
			if (dup) {
				duplicates++;
			}
			else {
				valid++;
			}
			rows.add(new PreviewRow(r.line(), r.date(), r.description(), amount, kind, dup, null));
		}
		CsvStatementParser.Mapping m = parsed.mapping();
		return new Preview(parsed.headers(), m.dateColumn(), m.descriptionColumn(), m.amountColumn(), rows, valid,
				duplicates, invalid, parsed.truncated());
	}

	@Transactional
	public ImportResult importRows(UUID userId, ImportRequest request) {
		LocalDate today = users.today(userId);
		LocalDate min = request.rows().stream().map(ImportRow::date).min(LocalDate::compareTo).orElseThrow();
		LocalDate max = request.rows().stream().map(ImportRow::date).max(LocalDate::compareTo).orElseThrow();
		if (max.isAfter(today)) {
			throw ApiException.badRequest("FUTURE_DATE", "Há linhas com data futura; remova-as antes de importar.");
		}
		Set<String> existing = new HashSet<>(existingKeys(userId, min, max));
		int created = 0;
		int skipped = 0;
		for (ImportRow r : request.rows()) {
			String key = key(r.kind(), r.date(), r.amount(), r.description());
			if (existing.contains(key)) {
				skipped++;
				continue;
			}
			UUID category = r.kind() == FinKind.EXPENSE ? request.expenseCategoryId() : request.incomeCategoryId();
			service.create(userId, new TransactionRequest(r.kind(), r.description().strip(), r.amount(), r.date(),
					category, false, NOTE, r.amount(), r.date()));
			created++;
		}
		return new ImportResult(created, skipped);
	}

	private Set<String> existingKeys(UUID userId, LocalDate from, LocalDate to) {
		Set<String> keys = new HashSet<>();
		for (Transaction t : transactions.findByUserIdAndPaidDateBetween(userId, from, to)) {
			keys.add(key(t.getKind(), t.getPaidDate(), t.getPaidAmount() != null ? t.getPaidAmount() : t.getAmount(),
					t.getDescription()));
		}
		return keys;
	}

	private static String key(FinKind kind, LocalDate date, BigDecimal amount, String description) {
		return kind + "|" + date + "|" + amount.setScale(2, java.math.RoundingMode.HALF_UP).toPlainString() + "|"
				+ description.strip().toLowerCase(Locale.ROOT);
	}

	private static int orAuto(Integer column) {
		return column == null ? -1 : column;
	}
}
