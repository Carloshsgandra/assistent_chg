package br.com.chg.assistente.tasks;

import java.time.LocalDate;
import java.util.UUID;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import br.com.chg.assistente.shared.domain.LifeArea;

public record TaskRequest(
		@NotBlank(message = "Descreva a tarefa.") @Size(max = 200, message = "Máximo de 200 caracteres.") String title,
		@Size(max = 5000, message = "Máximo de 5000 caracteres.") String notes,
		boolean important,
		boolean urgent,
		LifeArea area,
		LocalDate dueDate,
		LocalDate plannedDate,
		@Min(value = 1, message = "Estimativa mínima de 1 minuto.") @Max(value = 1440, message = "Estimativa máxima de 24 horas.") Integer estimateMinutes,
		Recurrence recurrence,
		UUID goalId) {
}
