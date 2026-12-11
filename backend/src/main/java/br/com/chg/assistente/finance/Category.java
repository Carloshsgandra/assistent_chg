package br.com.chg.assistente.finance;

import java.util.UUID;

import br.com.chg.assistente.shared.domain.OwnedEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;

@Entity
@Table(name = "fin_categories")
public class Category extends OwnedEntity {

	@Column(nullable = false, length = 60)
	private String name;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 8)
	private FinKind kind;

	private boolean archived;

	protected Category() {
	}

	Category(UUID userId, String name, FinKind kind) {
		super(userId);
		this.name = name.trim();
		this.kind = kind;
	}

	void apply(FinanceDtos.CategoryRequest r) {
		this.name = r.name().trim();
		this.kind = r.kind();
		this.archived = r.archived();
	}

	public String getName() {
		return name;
	}

	public FinKind getKind() {
		return kind;
	}

	public boolean isArchived() {
		return archived;
	}
}
