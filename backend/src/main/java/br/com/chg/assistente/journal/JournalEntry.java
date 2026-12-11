package br.com.chg.assistente.journal;

import java.time.LocalDate;
import java.util.UUID;

import br.com.chg.assistente.journal.JournalDtos.EntryKind;
import br.com.chg.assistente.journal.JournalDtos.EntryRequest;
import br.com.chg.assistente.journal.JournalDtos.EntryResponse;
import br.com.chg.assistente.shared.domain.OwnedEntity;
import br.com.chg.assistente.shared.domain.Texts;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;

@Entity
@Table(name = "journal_entries")
public class JournalEntry extends OwnedEntity {

	@Column(nullable = false)
	private LocalDate day;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 10)
	private EntryKind kind;

	private String title;

	@Column(nullable = false)
	private String content;

	private Integer mood;

	private Integer energy;

	protected JournalEntry() {
	}

	JournalEntry(UUID userId, EntryRequest request, LocalDate date) {
		super(userId);
		apply(request, date);
	}

	void apply(EntryRequest r, LocalDate date) {
		day = date;
		kind = r.kind();
		title = Texts.clean(r.title());
		content = r.content().strip();
		mood = r.mood();
		energy = r.energy();
	}

	EntryResponse toResponse() {
		return new EntryResponse(getId(), day, kind, title, content, mood, energy);
	}

	public LocalDate getDay() {
		return day;
	}

	public EntryKind getKind() {
		return kind;
	}

	public String getTitle() {
		return title;
	}

	public String getContent() {
		return content;
	}

	public Integer getMood() {
		return mood;
	}

	public Integer getEnergy() {
		return energy;
	}
}
