package br.com.chg.assistente.journal;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public final class JournalDtos {

	private JournalDtos() {
	}

	public enum EntryKind {
		DAILY, REFLECTION, GRATITUDE, LEARNING, PROBLEM, IDEA
	}

	public record EntryRequest(
			LocalDate date,
			@NotNull(message = "Escolha o tipo.") EntryKind kind,
			@Size(max = 160, message = "Máximo de 160 caracteres.") String title,
			@NotBlank(message = "Escreva algo.") @Size(max = 20000, message = "Máximo de 20000 caracteres.") String content,
			@Min(value = 1, message = "Humor de 1 a 5.") @Max(value = 5, message = "Humor de 1 a 5.") Integer mood,
			@Min(value = 1, message = "Energia de 1 a 5.") @Max(value = 5, message = "Energia de 1 a 5.") Integer energy) {
	}

	public record EntryResponse(UUID id, LocalDate date, EntryKind kind, String title, String content, Integer mood,
			Integer energy) {
	}

	public record MoodPoint(LocalDate date, Double mood, Double energy) {
	}

	/** Média diária de humor/energia nos últimos 30 dias, só dos dias com registro. */
	public record Insights(int entries30, Double avgMood30, Double avgEnergy30, List<MoodPoint> days) {
	}
}
