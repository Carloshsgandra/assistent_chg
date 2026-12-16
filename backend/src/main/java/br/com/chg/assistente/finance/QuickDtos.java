package br.com.chg.assistente.finance;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Contratos do widget/atalho e das suas chaves. */
public final class QuickDtos {

	private QuickDtos() {
	}

	public record ShortcutKeyRequest(
			@NotBlank(message = "Dê um nome à chave.") @Size(max = 60, message = "Máximo de 60 caracteres.") String name) {
	}

	public record ShortcutKeyResponse(UUID id, String name, Instant createdAt, Instant lastUsedAt) {
		static ShortcutKeyResponse of(ShortcutKey k) {
			return new ShortcutKeyResponse(k.getId(), k.getName(), k.getCreatedAt(), k.getLastUsedAt());
		}
	}

	/** {@code key} só existe nesta resposta: o servidor guarda apenas o hash. */
	public record NewShortcutKey(UUID id, String name, String key) {
	}

	public record QuickEntry(
			@NotNull(message = "Escolha receita ou despesa.") FinKind kind,
			@NotNull(message = "Informe o valor.") @DecimalMin(value = "0.01", message = "O valor deve ser positivo.") @Digits(integer = 12, fraction = 2, message = "Valor inválido.") BigDecimal amount,
			@Size(max = 160, message = "Máximo de 160 caracteres.") String description,
			UUID categoryId,
			LocalDate date,
			@Size(max = 64, message = "Identificador longo demais.") String requestId) {
	}

	public record QuickResult(String description, BigDecimal amount, FinKind kind, boolean duplicate,
			BigDecimal balance) {
	}

	public record QuickCategory(UUID id, String name, FinKind kind) {
	}

	/** balance: recebido menos pago no mês; projected: contando o que ainda está pendente. */
	public record QuickOverview(BigDecimal balance, BigDecimal projected, BigDecimal income, BigDecimal expense,
			BigDecimal spentToday, List<QuickCategory> categories) {
	}
}
