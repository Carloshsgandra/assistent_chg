package br.com.chg.assistente.finance;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public final class ImportDtos {

	private ImportDtos() {
	}

	/**
	 * content: texto do CSV (até ~1 MB). Colunas são índices a partir de 0; nulas = detectar. positiveIsExpense:
	 * em faturas de cartão os gastos vêm positivos.
	 */
	public record PreviewRequest(@NotBlank(message = "Envie o conteúdo do arquivo.") @Size(max = 1_000_000, message = "Arquivo grande demais (máximo de 1 MB).") String content,
			@Min(0) @Max(50) Integer dateColumn, @Min(0) @Max(50) Integer descriptionColumn,
			@Min(0) @Max(50) Integer amountColumn, boolean positiveIsExpense) {
	}

	/** duplicate: já existe lançamento pago com mesma data, tipo, valor e descrição. */
	public record PreviewRow(int line, LocalDate date, String description, BigDecimal amount, FinKind kind,
			boolean duplicate, String error) {
	}

	public record Preview(List<String> headers, int dateColumn, int descriptionColumn, int amountColumn,
			List<PreviewRow> rows, int valid, int duplicates, int invalid, boolean truncated) {
	}

	public record ImportRow(@NotNull(message = "Data obrigatória.") LocalDate date,
			@NotBlank(message = "Descrição obrigatória.") @Size(max = 160) String description,
			@NotNull @DecimalMin(value = "0.01", message = "Valor deve ser positivo.") @Digits(integer = 12, fraction = 2) BigDecimal amount,
			@NotNull FinKind kind) {
	}

	public record ImportRequest(@NotEmpty(message = "Nada para importar.") @Size(max = CsvStatementParser.MAX_ROWS) List<@Valid ImportRow> rows,
			UUID expenseCategoryId, UUID incomeCategoryId) {
	}

	public record ImportResult(int created, int skippedDuplicates) {
	}
}
