package br.com.chg.assistente.finance;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;
import java.util.UUID;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Contratos HTTP do módulo financeiro. */
public final class FinanceDtos {

	private FinanceDtos() {
	}

	private static final String MONEY = "Valor inválido (até 12 dígitos e 2 casas).";

	public record CategoryRequest(
			@NotBlank(message = "Informe o nome.") @Size(max = 60, message = "Máximo de 60 caracteres.") String name,
			@NotNull(message = "Escolha receita ou despesa.") FinKind kind, boolean archived) {
	}

	public record CategoryResponse(UUID id, String name, FinKind kind, boolean archived) {
		static CategoryResponse of(Category c) {
			return new CategoryResponse(c.getId(), c.getName(), c.getKind(), c.isArchived());
		}
	}

	public record TransactionRequest(
			@NotNull(message = "Escolha receita ou despesa.") FinKind kind,
			@NotBlank(message = "Descreva o lançamento.") @Size(max = 160, message = "Máximo de 160 caracteres.") String description,
			@NotNull(message = "Informe o valor.") @DecimalMin(value = "0.01", message = "O valor deve ser positivo.") @Digits(integer = 12, fraction = 2, message = MONEY) BigDecimal amount,
			@NotNull(message = "Informe a data.") LocalDate dueDate,
			UUID categoryId,
			boolean fixed,
			@Size(max = 2000, message = "Máximo de 2000 caracteres.") String notes,
			@DecimalMin(value = "0.01", message = "O valor deve ser positivo.") @Digits(integer = 12, fraction = 2, message = MONEY) BigDecimal paidAmount,
			LocalDate paidDate) {
	}

	public record PayRequest(
			@DecimalMin(value = "0.01", message = "O valor deve ser positivo.") @Digits(integer = 12, fraction = 2, message = MONEY) BigDecimal amount,
			LocalDate date) {
	}

	/** status: PAID, PENDING ou OVERDUE (pendente com data já passada). */
	public record TransactionResponse(UUID id, FinKind kind, String description, BigDecimal amount, LocalDate dueDate,
			BigDecimal paidAmount, LocalDate paidDate, String status, UUID categoryId, String categoryName,
			boolean fixed, UUID debtId, String notes, UUID installmentGroup) {
	}

	/** {@code transaction.amount} é o valor total da compra, dividido em {@code count} parcelas mensais. */
	public record InstallmentRequest(@NotNull(message = "Informe o lançamento.") @Valid TransactionRequest transaction,
			@Min(value = 2, message = "De 2 a 60 parcelas.") @Max(value = 60, message = "De 2 a 60 parcelas.") int count) {
	}

	public enum BulkAction {
		PAY, UNPAY, DELETE, CATEGORIZE
	}

	public record BulkRequest(
			@NotNull @Size(min = 1, max = 200, message = "Selecione de 1 a 200 lançamentos.") List<@NotNull UUID> ids,
			@NotNull(message = "Escolha a ação.") BulkAction action,
			UUID categoryId) {
	}

	public record BulkResult(int affected) {
	}

	public record BudgetLimit(@NotNull(message = "Informe a categoria.") UUID categoryId,
			@NotNull(message = "Informe o limite.") @DecimalMin(value = "0.01", message = "O limite deve ser positivo.") @Digits(integer = 12, fraction = 2, message = MONEY) BigDecimal amount) {
	}

	public record BudgetRequest(@NotNull @Size(max = 100, message = "Máximo de 100 limites.") List<@Valid BudgetLimit> limits) {
	}

	public record DebtRequest(
			@NotBlank(message = "Informe o credor.") @Size(max = 120, message = "Máximo de 120 caracteres.") String creditor,
			@Size(max = 2000, message = "Máximo de 2000 caracteres.") String description,
			@NotNull(message = "Informe o valor original.") @DecimalMin(value = "0.01", message = "O valor deve ser positivo.") @Digits(integer = 12, fraction = 2, message = MONEY) BigDecimal originalAmount,
			@DecimalMin(value = "0.00", message = "O saldo não pode ser negativo.") @Digits(integer = 12, fraction = 2, message = MONEY) BigDecimal balance,
			@DecimalMin(value = "0.000", message = "Taxa inválida.") @DecimalMax(value = "100.000", message = "Taxa inválida.") @Digits(integer = 3, fraction = 3, message = "Taxa inválida.") BigDecimal monthlyInterestRate,
			@DecimalMin(value = "0.01", message = "O valor deve ser positivo.") @Digits(integer = 12, fraction = 2, message = MONEY) BigDecimal minimumPayment,
			@Min(value = 1, message = "Dia de 1 a 31.") @Max(value = 31, message = "Dia de 1 a 31.") Integer dueDay) {
	}

	public record DebtPaymentRequest(
			@NotNull(message = "Informe o valor.") @DecimalMin(value = "0.01", message = "O valor deve ser positivo.") @Digits(integer = 12, fraction = 2, message = MONEY) BigDecimal amount,
			LocalDate date) {
	}

	/**
	 * monthsToPayOff: estimativa pagando o mínimo informado com a taxa informada; null se faltam dados.
	 * neverPaysOff: o mínimo não cobre os juros do mês — a dívida cresce.
	 */
	public record DebtResponse(UUID id, String creditor, String description, BigDecimal originalAmount,
			BigDecimal balance, BigDecimal monthlyInterestRate, BigDecimal minimumPayment, Integer dueDay,
			int paidPercent, Integer monthsToPayOff, boolean neverPaysOff, List<TransactionResponse> payments) {
	}

	public record SavingsRequest(
			@NotBlank(message = "Dê um nome à caixinha.") @Size(max = 80, message = "Máximo de 80 caracteres.") String name,
			@NotNull(message = "Escolha o tipo.") Savings.Kind kind,
			@DecimalMin(value = "0.01", message = "A meta deve ser positiva.") @Digits(integer = 12, fraction = 2, message = MONEY) BigDecimal targetAmount,
			LocalDate targetDate,
			UUID goalId,
			boolean archived,
			@Size(max = 2000, message = "Máximo de 2000 caracteres.") String notes) {
	}

	public record MoveRequest(
			@NotNull(message = "Informe o valor.") @Digits(integer = 12, fraction = 2, message = MONEY) BigDecimal amount,
			LocalDate date,
			@Size(max = 200, message = "Máximo de 200 caracteres.") String note) {
	}

	public record MoveResponse(UUID id, LocalDate date, BigDecimal amount, String note) {
	}

	/**
	 * suggestedMonthly: quanto guardar por mês, em partes iguais, para chegar à meta no prazo (cálculo simples,
	 * sem rendimento). monthsLeft conta o mês atual.
	 */
	public record SavingsResponse(UUID id, String name, Savings.Kind kind, BigDecimal targetAmount,
			LocalDate targetDate, UUID goalId, boolean archived, String notes, BigDecimal balance, Integer progress,
			BigDecimal remaining, Integer monthsLeft, BigDecimal suggestedMonthly, List<MoveResponse> moves) {
	}

	public record Totals(BigDecimal total, BigDecimal realized, BigDecimal pending) {
	}

	public record CategorySpend(UUID categoryId, String name, BigDecimal total, BigDecimal realized,
			BigDecimal limit, Integer percent, boolean over) {
	}

	public record MonthPoint(YearMonth month, BigDecimal income, BigDecimal expense) {
	}

	/**
	 * Resumo do mês. "total" = pago (pelo valor efetivo) + pendente (pelo previsto); "realized" = só o pago.
	 * expenseChangePercent compara o total de despesas com o mês anterior (null se o anterior foi zero).
	 */
	public record Summary(YearMonth month, Totals income, Totals expense, BigDecimal balanceRealized,
			BigDecimal balanceProjected, BigDecimal fixedExpenses, BigDecimal variableExpenses,
			List<CategorySpend> byCategory, List<MonthPoint> history, Integer expenseChangePercent,
			List<TransactionResponse> upcoming, int overdueCount, BigDecimal savingsBalance, BigDecimal debtBalance,
			boolean hasFixedToCopy) {
	}
}
