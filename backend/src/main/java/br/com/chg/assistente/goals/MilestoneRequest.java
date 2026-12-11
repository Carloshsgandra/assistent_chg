package br.com.chg.assistente.goals;

import java.time.LocalDate;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record MilestoneRequest(
		@NotBlank(message = "Descreva a etapa.") @Size(max = 200, message = "Máximo de 200 caracteres.") String title,
		LocalDate dueDate,
		boolean done) {
}
