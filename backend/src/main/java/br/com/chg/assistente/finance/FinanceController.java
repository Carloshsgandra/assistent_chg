package br.com.chg.assistente.finance;

import java.time.YearMonth;
import java.util.List;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import br.com.chg.assistente.finance.FinanceDtos.BudgetLimit;
import br.com.chg.assistente.finance.FinanceDtos.BudgetRequest;
import br.com.chg.assistente.finance.FinanceDtos.BulkRequest;
import br.com.chg.assistente.finance.FinanceDtos.BulkResult;
import br.com.chg.assistente.finance.FinanceDtos.InstallmentRequest;
import br.com.chg.assistente.finance.QuickDtos.NewShortcutKey;
import br.com.chg.assistente.finance.QuickDtos.ShortcutKeyRequest;
import br.com.chg.assistente.finance.QuickDtos.ShortcutKeyResponse;
import br.com.chg.assistente.finance.FinanceDtos.CategoryRequest;
import br.com.chg.assistente.finance.FinanceDtos.CategoryResponse;
import br.com.chg.assistente.finance.FinanceDtos.DebtPaymentRequest;
import br.com.chg.assistente.finance.FinanceDtos.DebtRequest;
import br.com.chg.assistente.finance.FinanceDtos.DebtResponse;
import br.com.chg.assistente.finance.FinanceDtos.MoveRequest;
import br.com.chg.assistente.finance.FinanceDtos.PayRequest;
import br.com.chg.assistente.finance.FinanceDtos.SavingsRequest;
import br.com.chg.assistente.finance.FinanceDtos.SavingsResponse;
import br.com.chg.assistente.finance.FinanceDtos.Summary;
import br.com.chg.assistente.finance.FinanceDtos.TransactionRequest;
import br.com.chg.assistente.finance.FinanceDtos.TransactionResponse;
import br.com.chg.assistente.shared.security.CurrentUser;
import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/finance")
public class FinanceController {

	private final CategoryService categories;
	private final TransactionService transactions;
	private final BudgetService budgets;
	private final DebtService debts;
	private final SavingsService savings;
	private final FinanceSummaryService summaries;
	private final ShortcutKeyService shortcutKeys;

	FinanceController(CategoryService categories, TransactionService transactions, BudgetService budgets,
			DebtService debts, SavingsService savings, FinanceSummaryService summaries,
			ShortcutKeyService shortcutKeys) {
		this.categories = categories;
		this.transactions = transactions;
		this.budgets = budgets;
		this.debts = debts;
		this.savings = savings;
		this.summaries = summaries;
		this.shortcutKeys = shortcutKeys;
	}

	@GetMapping("/summary")
	public Summary summary(@AuthenticationPrincipal Jwt jwt, @RequestParam(required = false) YearMonth month) {
		return summaries.summary(CurrentUser.id(jwt), month);
	}

	// Categorias

	@GetMapping("/categories")
	public List<CategoryResponse> categories(@AuthenticationPrincipal Jwt jwt) {
		return categories.list(CurrentUser.id(jwt));
	}

	@PostMapping("/categories")
	@ResponseStatus(HttpStatus.CREATED)
	public CategoryResponse createCategory(@AuthenticationPrincipal Jwt jwt,
			@Valid @RequestBody CategoryRequest request) {
		return categories.create(CurrentUser.id(jwt), request);
	}

	@PostMapping("/categories/defaults")
	@ResponseStatus(HttpStatus.CREATED)
	public List<CategoryResponse> createDefaultCategories(@AuthenticationPrincipal Jwt jwt) {
		return categories.createDefaults(CurrentUser.id(jwt));
	}

	@PutMapping("/categories/{id}")
	public CategoryResponse updateCategory(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
			@Valid @RequestBody CategoryRequest request) {
		return categories.update(CurrentUser.id(jwt), id, request);
	}

	@DeleteMapping("/categories/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void deleteCategory(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
		categories.delete(CurrentUser.id(jwt), id);
	}

	// Lançamentos

	@GetMapping("/transactions")
	public List<TransactionResponse> transactions(@AuthenticationPrincipal Jwt jwt,
			@RequestParam(required = false) YearMonth month, @RequestParam(required = false) FinKind kind,
			@RequestParam(required = false) UUID categoryId, @RequestParam(required = false) Status status) {
		return transactions.list(CurrentUser.id(jwt), month, kind, categoryId, status == null ? null : status.name());
	}

	public enum Status {
		PAID, PENDING
	}

	@PostMapping("/transactions")
	@ResponseStatus(HttpStatus.CREATED)
	public TransactionResponse createTransaction(@AuthenticationPrincipal Jwt jwt,
			@Valid @RequestBody TransactionRequest request) {
		return transactions.create(CurrentUser.id(jwt), request);
	}

	@PutMapping("/transactions/{id}")
	public TransactionResponse updateTransaction(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
			@Valid @RequestBody TransactionRequest request) {
		return transactions.update(CurrentUser.id(jwt), id, request);
	}

	@DeleteMapping("/transactions/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void deleteTransaction(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
			@RequestParam(defaultValue = "false") boolean following) {
		if (following) {
			transactions.deleteFollowing(CurrentUser.id(jwt), id);
		}
		else {
			transactions.delete(CurrentUser.id(jwt), id);
		}
	}

	@PostMapping("/transactions/installments")
	@ResponseStatus(HttpStatus.CREATED)
	public List<TransactionResponse> createInstallments(@AuthenticationPrincipal Jwt jwt,
			@Valid @RequestBody InstallmentRequest request) {
		return transactions.createInstallments(CurrentUser.id(jwt), request);
	}

	@PostMapping("/transactions/bulk")
	public BulkResult bulk(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody BulkRequest request) {
		return transactions.bulk(CurrentUser.id(jwt), request);
	}

	// Chaves do widget/atalho

	@GetMapping("/shortcut-keys")
	public List<ShortcutKeyResponse> shortcutKeys(@AuthenticationPrincipal Jwt jwt) {
		return shortcutKeys.list(CurrentUser.id(jwt));
	}

	@PostMapping("/shortcut-keys")
	@ResponseStatus(HttpStatus.CREATED)
	public NewShortcutKey createShortcutKey(@AuthenticationPrincipal Jwt jwt,
			@Valid @RequestBody ShortcutKeyRequest request) {
		return shortcutKeys.create(CurrentUser.id(jwt), request.name());
	}

	@DeleteMapping("/shortcut-keys/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void revokeShortcutKey(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
		shortcutKeys.revoke(CurrentUser.id(jwt), id);
	}

	@PostMapping("/transactions/{id}/pay")
	public TransactionResponse pay(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
			@Valid @RequestBody(required = false) PayRequest request) {
		return transactions.pay(CurrentUser.id(jwt), id, request);
	}

	@PostMapping("/transactions/{id}/unpay")
	public TransactionResponse unpay(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
		return transactions.unpay(CurrentUser.id(jwt), id);
	}

	@PostMapping("/months/{month}/copy-fixed")
	public List<TransactionResponse> copyFixed(@AuthenticationPrincipal Jwt jwt, @PathVariable YearMonth month) {
		return transactions.copyFixed(CurrentUser.id(jwt), month);
	}

	// Limites (orçamento)

	@GetMapping("/budgets/{month}")
	public List<BudgetLimit> budget(@AuthenticationPrincipal Jwt jwt, @PathVariable YearMonth month) {
		return budgets.get(CurrentUser.id(jwt), month);
	}

	@PutMapping("/budgets/{month}")
	public List<BudgetLimit> replaceBudget(@AuthenticationPrincipal Jwt jwt, @PathVariable YearMonth month,
			@Valid @RequestBody BudgetRequest request) {
		return budgets.replace(CurrentUser.id(jwt), month, request);
	}

	@PostMapping("/budgets/{month}/copy-previous")
	public List<BudgetLimit> copyBudget(@AuthenticationPrincipal Jwt jwt, @PathVariable YearMonth month) {
		return budgets.copyPrevious(CurrentUser.id(jwt), month);
	}

	// Dívidas

	@GetMapping("/debts")
	public List<DebtResponse> debts(@AuthenticationPrincipal Jwt jwt) {
		return debts.list(CurrentUser.id(jwt));
	}

	@PostMapping("/debts")
	@ResponseStatus(HttpStatus.CREATED)
	public DebtResponse createDebt(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody DebtRequest request) {
		return debts.create(CurrentUser.id(jwt), request);
	}

	@PutMapping("/debts/{id}")
	public DebtResponse updateDebt(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
			@Valid @RequestBody DebtRequest request) {
		return debts.update(CurrentUser.id(jwt), id, request);
	}

	@DeleteMapping("/debts/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void deleteDebt(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
		debts.delete(CurrentUser.id(jwt), id);
	}

	@PostMapping("/debts/{id}/payments")
	public DebtResponse payDebt(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
			@Valid @RequestBody DebtPaymentRequest request) {
		return debts.pay(CurrentUser.id(jwt), id, request);
	}

	// Caixinhas

	@GetMapping("/savings")
	public List<SavingsResponse> savings(@AuthenticationPrincipal Jwt jwt) {
		return savings.list(CurrentUser.id(jwt));
	}

	@PostMapping("/savings")
	@ResponseStatus(HttpStatus.CREATED)
	public SavingsResponse createSavings(@AuthenticationPrincipal Jwt jwt,
			@Valid @RequestBody SavingsRequest request) {
		return savings.create(CurrentUser.id(jwt), request);
	}

	@PutMapping("/savings/{id}")
	public SavingsResponse updateSavings(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
			@Valid @RequestBody SavingsRequest request) {
		return savings.update(CurrentUser.id(jwt), id, request);
	}

	@DeleteMapping("/savings/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public void deleteSavings(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
		savings.delete(CurrentUser.id(jwt), id);
	}

	@PostMapping("/savings/{id}/moves")
	public SavingsResponse move(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
			@Valid @RequestBody MoveRequest request) {
		return savings.move(CurrentUser.id(jwt), id, request);
	}

	@DeleteMapping("/savings/{id}/moves/{moveId}")
	public SavingsResponse deleteMove(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id,
			@PathVariable UUID moveId) {
		return savings.deleteMove(CurrentUser.id(jwt), id, moveId);
	}
}
