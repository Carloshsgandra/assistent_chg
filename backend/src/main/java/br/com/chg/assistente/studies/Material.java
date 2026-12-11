package br.com.chg.assistente.studies;

import java.util.UUID;

import br.com.chg.assistente.shared.domain.OwnedEntity;
import br.com.chg.assistente.shared.domain.Texts;
import br.com.chg.assistente.studies.StudyDtos.MaterialRequest;
import br.com.chg.assistente.studies.StudyDtos.MaterialResponse;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;

@Entity
@Table(name = "study_materials")
public class Material extends OwnedEntity {

	@Column(name = "subject_id", nullable = false)
	private UUID subjectId;

	@Column(nullable = false, length = 160)
	private String title;

	private String url;

	private String notes;

	protected Material() {
	}

	Material(UUID userId, MaterialRequest request) {
		super(userId);
		apply(request);
	}

	void apply(MaterialRequest r) {
		subjectId = r.subjectId();
		title = r.title().trim();
		url = Texts.clean(r.url());
		notes = Texts.clean(r.notes());
	}

	MaterialResponse toResponse() {
		return new MaterialResponse(getId(), subjectId, title, url, notes);
	}

	public UUID getSubjectId() {
		return subjectId;
	}
}
