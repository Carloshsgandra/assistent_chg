package br.com.chg.assistente.goals;

import java.math.BigDecimal;
import java.time.LocalDate;

import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record GoalRequest(
		@NotBlank(message = "Informe o objetivo.") @Size(max = 160, message = "Máximo de 160 caracteres.") String title,
		@Size(max = 5000, message = "Máximo de 5000 caracteres.") String description,
		@Size(max = 2000, message = "Máximo de 2000 caracteres.") String motivation,
		@NotNull(message = "Escolha uma categoria.") GoalCategory category,
		@NotNull(message = "Informe o ano.") @Min(value = 2020, message = "Ano inválido.") @Max(value = 2100, message = "Ano inválido.") Integer targetYear,
		@Min(value = 1, message = "Trimestre de 1 a 4.") @Max(value = 4, message = "Trimestre de 1 a 4.") Integer targetQuarter,
		LocalDate deadline,
		@Size(max = 40, message = "Máximo de 40 caracteres.") String metricUnit,
		@Digits(integer = 12, fraction = 2, message = "Número inválido.") BigDecimal metricStart,
		@Digits(integer = 12, fraction = 2, message = "Número inválido.") BigDecimal metricCurrent,
		@Digits(integer = 12, fraction = 2, message = "Número inválido.") BigDecimal metricTarget,
		GoalStatus status) {
}
