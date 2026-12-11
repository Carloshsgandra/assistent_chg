package br.com.chg.assistente.decisions;

import java.time.LocalDate;
import java.util.UUID;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public final class DecisionDtos {

	private DecisionDtos() {
	}

	public enum Status {
		OPEN, DECIDED, REVIEWED
	}

	/**
	 * outcome: o que de fato aconteceu depois (fatos). lessons: o que se conclui disso (interpretação). Os campos são
	 * separados de propósito.
	 */
	public record DecisionRequest(
			@NotBlank(message = "Informe a decisão a tomar.") @Size(max = 160, message = "Máximo de 160 caracteres.") String title,
			@Size(max = 10000, message = "Máximo de 10000 caracteres.") String context,
			@Size(max = 10000, message = "Máximo de 10000 caracteres.") String problem,
			@Size(max = 10000, message = "Máximo de 10000 caracteres.") String alternatives,
			@Size(max = 10000, message = "Máximo de 10000 caracteres.") String decision,
			@Size(max = 10000, message = "Máximo de 10000 caracteres.") String justification,
			@NotNull(message = "Escolha a situação.") Status status,
			LocalDate decidedOn,
			LocalDate reviewDate,
			@Size(max = 10000, message = "Máximo de 10000 caracteres.") String outcome,
			@Size(max = 10000, message = "Máximo de 10000 caracteres.") String lessons,
			UUID goalId) {
	}

	public record DecisionResponse(UUID id, String title, String context, String problem, String alternatives,
			String decision, String justification, Status status, LocalDate decidedOn, LocalDate reviewDate,
			String outcome, String lessons, UUID goalId, boolean reviewDue) {
	}
}
