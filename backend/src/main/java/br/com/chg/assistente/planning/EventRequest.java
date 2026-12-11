package br.com.chg.assistente.planning;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.Set;
import java.util.UUID;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import br.com.chg.assistente.shared.domain.LifeArea;

public record EventRequest(
		@NotBlank(message = "Informe o título.") @Size(max = 160, message = "Máximo de 160 caracteres.") String title,
		@Size(max = 5000, message = "Máximo de 5000 caracteres.") String notes,
		@Size(max = 200, message = "Máximo de 200 caracteres.") String location,
		@NotNull(message = "Escolha a área.") LifeArea category,
		@NotNull(message = "Escolha o tipo.") EventKind kind,
		@NotNull(message = "Informe a data.") LocalDate date,
		LocalTime startTime,
		LocalTime endTime,
		Set<DayOfWeek> repeatDays,
		LocalDate repeatUntil,
		UUID taskId) {
}
