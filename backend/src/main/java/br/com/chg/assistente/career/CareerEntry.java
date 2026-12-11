package br.com.chg.assistente.career;

import java.time.LocalDate;
import java.util.UUID;

import br.com.chg.assistente.career.CareerDtos.EntryKind;
import br.com.chg.assistente.career.CareerDtos.EntryRequest;
import br.com.chg.assistente.career.CareerDtos.EntryResponse;
import br.com.chg.assistente.career.CareerDtos.EntryStatus;
import br.com.chg.assistente.shared.domain.OwnedEntity;
import br.com.chg.assistente.shared.domain.Texts;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;

/** Projeto, certificação, curso, experiência, conquista ou preparação para entrevista. */
@Entity
@Table(name = "career_entries")
public class CareerEntry extends OwnedEntity {

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 14)
	private EntryKind kind;

	@Column(nullable = false, length = 160)
	private String title;

	private String organization;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 12)
	private EntryStatus status;

	@Column(name = "start_date")
	private LocalDate startDate;

	@Column(name = "end_date")
	private LocalDate endDate;

	private String url;

	private String description;

	private boolean portfolio;

	protected CareerEntry() {
	}

	CareerEntry(UUID userId, EntryRequest request) {
		super(userId);
		apply(request);
	}

	void apply(EntryRequest r) {
		kind = r.kind();
		title = r.title().trim();
		organization = Texts.clean(r.organization());
		status = r.status();
		startDate = r.startDate();
		endDate = r.endDate();
		url = Texts.clean(r.url());
		description = Texts.clean(r.description());
		portfolio = r.portfolio();
	}

	EntryResponse toResponse() {
		return new EntryResponse(getId(), kind, title, organization, status, startDate, endDate, url, description,
				portfolio);
	}

	public EntryKind getKind() {
		return kind;
	}

	public EntryStatus getStatus() {
		return status;
	}

	public boolean isPortfolio() {
		return portfolio;
	}

	public LocalDate getStartDate() {
		return startDate;
	}
}
