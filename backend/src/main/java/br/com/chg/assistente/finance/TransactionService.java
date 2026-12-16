package br.com.chg.assistente.finance;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import br.com.chg.assistente.finance.FinanceDtos.BulkRequest;
import br.com.chg.assistente.finance.FinanceDtos.BulkResult;
import br.com.chg.assistente.finance.FinanceDtos.InstallmentRequest;
import br.com.chg.assistente.finance.FinanceDtos.PayRequest;
import br.com.chg.assistente.finance.FinanceDtos.TransactionRequest;
import br.com.chg.assistente.finance.FinanceDtos.TransactionResponse;
import br.com.chg.assistente.shared.web.ApiException;
import br.com.chg.assistente.users.UserService;

@Service
public class TransactionService {

	private final TransactionRepository transactions;
	private final CategoryService categories;
	private final UserService users;

	TransactionService(TransactionRepository transactions, CategoryService categories, UserService users) {
		this.transactions = transactions;
		this.categories = categories;
		this.users = users;
	}

	@Transactional(readOnly = true)
	public List<TransactionResponse> list(UUID userId, YearMonth month, FinKind kind, UUID categoryId,
			String status) {
		LocalDate today = users.today(userId);
		YearMonth m = month == null ? YearMonth.from(today) : month;
		Map<UUID, Category> cats = categories.byId(userId);
		return transactions.findByUserIdAndDueDateBetweenOrderByDueDateAscCreatedAtAsc(userId, m.atDay(1),
				m.atEndOfMonth())
			.stream()
			.filter(t -> kind == null || t.getKind() == kind)
			.filter(t -> categoryId == null || categoryId.equals(t.getCategoryId()))
			.filter(t -> status == null || status.equals("PAID") == t.isPaid())
			.map(t -> toResponse(t, cats, today))
			.toList();
	}

	@Transactional
	public TransactionResponse create(UUID userId, TransactionRequest request) {
		validate(userId, request);
		Transaction t = transactions.save(new Transaction(userId, request));
		return toResponse(userId, t);
	}

	@Transactional
	public TransactionResponse update(UUID userId, UUID id, TransactionRequest request) {
		validate(userId, request);
		Transaction t = require(userId, id);
		t.apply(request);
		return toResponse(userId, t);
	}

	@Transactional
	public void delete(UUID userId, UUID id) {
		transactions.delete(require(userId, id));
	}

	/** Exclui esta parcela e as seguintes da mesma compra. */
	@Transactional
	public void deleteFollowing(UUID userId, UUID id) {
		Transaction t = require(userId, id);
		if (t.getInstallmentGroup() == null) {
			transactions.delete(t);
			return;
		}
		transactions.deleteAll(transactions.findByUserIdAndInstallmentGroupAndDueDateGreaterThanEqual(userId,
				t.getInstallmentGroup(), t.getDueDate()));
	}

	@Transactional
	public List<TransactionResponse> createInstallments(UUID userId, InstallmentRequest request) {
		TransactionRequest base = request.transaction();
		validate(userId, base);
		int count = request.count();
		BigDecimal total = base.amount();
		BigDecimal part = total.divide(BigDecimal.valueOf(count), 2, RoundingMode.DOWN);
		if (part.signum() == 0) {
			throw ApiException.badRequest("INSTALLMENT_TOO_SMALL", "O valor é pequeno demais para essa quantidade.");
		}
		// Os centavos que sobram da divisão vão para a primeira parcela.
		BigDecimal first = total.subtract(part.multiply(BigDecimal.valueOf(count - 1L)));
		UUID group = UUID.randomUUID();
		List<Transaction> created = new ArrayList<>(count);
		for (int i = 0; i < count; i++) {
			String suffix = " (" + (i + 1) + "/" + count + ")";
			String name = base.description().trim();
			name = name.substring(0, Math.min(name.length(), 160 - suffix.length())) + suffix;
			boolean paid = i == 0 && base.paidDate() != null;
			Transaction t = new Transaction(userId,
					new TransactionRequest(base.kind(), name, i == 0 ? first : part, base.dueDate().plusMonths(i),
							base.categoryId(), false, base.notes(), null, paid ? base.paidDate() : null));
			t.setInstallmentGroup(group);
			created.add(t);
		}
		Map<UUID, Category> cats = categories.byId(userId);
		LocalDate today = users.today(userId);
		return transactions.saveAll(created).stream().map(t -> toResponse(t, cats, today)).toList();
	}

	/** Ação em vários lançamentos: tudo ou nada. */
	@Transactional
	public BulkResult bulk(UUID userId, BulkRequest request) {
		List<UUID> ids = request.ids().stream().distinct().toList();
		List<Transaction> found = transactions.findByUserIdAndIdIn(userId, ids);
		if (found.size() != ids.size()) {
			throw ApiException.notFound("TRANSACTION_NOT_FOUND", "Lançamento não encontrado.");
		}
		LocalDate today = users.today(userId);
		int affected = 0;
		for (Transaction t : found) {
			switch (request.action()) {
				case PAY -> {
					if (t.isPaid()) {
						continue;
					}
					t.pay(t.getAmount(), today);
				}
				case UNPAY -> {
					if (!t.isPaid()) {
						continue;
					}
					t.unpay();
				}
				case DELETE -> transactions.delete(t);
				case CATEGORIZE -> {
					categories.requireCompatible(userId, request.categoryId(), t.getKind());
					t.setCategoryId(request.categoryId());
				}
			}
			affected++;
		}
		return new BulkResult(affected);
	}

	@Transactional
	public TransactionResponse pay(UUID userId, UUID id, PayRequest request) {
		Transaction t = require(userId, id);
		LocalDate today = users.today(userId);
		LocalDate date = request == null || request.date() == null ? today : request.date();
		if (date.isAfter(today)) {
			throw ApiException.badRequest("FUTURE_DATE", "O pagamento não pode ter data futura.");
		}
		t.pay(request == null || request.amount() == null ? t.getAmount() : request.amount(), date);
		return toResponse(userId, t);
	}

	@Transactional
	public TransactionResponse unpay(UUID userId, UUID id) {
		Transaction t = require(userId, id);
		t.unpay();
		return toResponse(userId, t);
	}

	/**
	 * Planeja o mês copiando os lançamentos fixos do mês anterior como pendentes (mesmo dia, ajustado ao fim do
	 * mês). Idempotente: o que já foi copiado não é duplicado.
	 */
	@Transactional
	public List<TransactionResponse> copyFixed(UUID userId, YearMonth month) {
		YearMonth previous = month.minusMonths(1);
		int created = 0;
		for (Transaction t : transactions.findByUserIdAndFixedTrueAndDueDateBetween(userId, previous.atDay(1),
				previous.atEndOfMonth())) {
			LocalDate date = month.atDay(Math.min(t.getDueDate().getDayOfMonth(), month.lengthOfMonth()));
			UUID source = t.getSourceId() == null ? t.getId() : t.getSourceId();
			if (!transactions.existsByUserIdAndSourceIdAndDueDate(userId, source, date)) {
				transactions.save(t.copyTo(date));
				created++;
			}
		}
		if (created == 0) {
			throw ApiException.conflict("NOTHING_TO_COPY", "Não há lançamentos fixos novos para copiar do mês anterior.");
		}
		return list(userId, month, null, null, null);
	}

	boolean hasFixedToCopy(UUID userId, YearMonth month) {
		YearMonth previous = month.minusMonths(1);
		return transactions.findByUserIdAndFixedTrueAndDueDateBetween(userId, previous.atDay(1), previous.atEndOfMonth())
			.stream()
			.anyMatch(t -> !transactions.existsByUserIdAndSourceIdAndDueDate(userId,
					t.getSourceId() == null ? t.getId() : t.getSourceId(),
					month.atDay(Math.min(t.getDueDate().getDayOfMonth(), month.lengthOfMonth()))));
	}

	Transaction require(UUID userId, UUID id) {
		return transactions.findByIdAndUserId(id, userId)
			.orElseThrow(() -> ApiException.notFound("TRANSACTION_NOT_FOUND", "Lançamento não encontrado."));
	}

	private void validate(UUID userId, TransactionRequest r) {
		categories.requireCompatible(userId, r.categoryId(), r.kind());
		if (r.paidAmount() != null && r.paidDate() == null) {
			throw ApiException.badRequest("PAID_DATE_REQUIRED", "Informe a data do pagamento.");
		}
		if (r.paidDate() != null && r.paidDate().isAfter(users.today(userId))) {
			throw ApiException.badRequest("FUTURE_DATE", "O pagamento não pode ter data futura.");
		}
	}

	TransactionResponse toResponse(UUID userId, Transaction t) {
		return toResponse(t, categories.byId(userId), users.today(userId));
	}

	static TransactionResponse toResponse(Transaction t, Map<UUID, Category> cats, LocalDate today) {
		String status = t.isPaid() ? "PAID" : t.getDueDate().isBefore(today) ? "OVERDUE" : "PENDING";
		Category c = t.getCategoryId() == null ? null : cats.get(t.getCategoryId());
		return new TransactionResponse(t.getId(), t.getKind(), t.getDescription(), t.getAmount(), t.getDueDate(),
				t.getPaidAmount(), t.getPaidDate(), status, t.getCategoryId(), c == null ? null : c.getName(),
				t.isFixed(), t.getDebtId(), t.getNotes(), t.getInstallmentGroup());
	}
}
