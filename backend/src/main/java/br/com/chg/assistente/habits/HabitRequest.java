package br.com.chg.assistente.habits;

import java.time.DayOfWeek;
import java.util.Set;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;

public record HabitRequest(
		@NotBlank(message = "Dê um nome ao hábito.") @Size(max = 120, message = "Máximo de 120 caracteres.") String name,
		@Size(max = 2000, message = "Máximo de 2000 caracteres.") String description,
		@NotEmpty(message = "Escolha ao menos um dia da semana.") Set<DayOfWeek> days,
		boolean archived) {
}
