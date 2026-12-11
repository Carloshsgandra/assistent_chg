package br.com.chg.assistente.studies;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import br.com.chg.assistente.shared.web.ApiException;
import br.com.chg.assistente.studies.StudyDtos.MaterialRequest;
import br.com.chg.assistente.studies.StudyDtos.MaterialResponse;
import br.com.chg.assistente.studies.StudyDtos.SubjectKind;
import br.com.chg.assistente.studies.StudyDtos.SubjectRequest;
import br.com.chg.assistente.studies.StudyDtos.SubjectResponse;

/** Disciplinas/áreas de estudo e seus materiais. */
@Service
public class SubjectService {

	/** Áreas prioritárias de programação definidas no escopo do projeto; criadas só quando o usuário pede. */
	static final List<String> PROGRAMMING_AREAS = List.of("Java", "Spring Boot", "REST APIs", "Angular", "SQL",
			"Git e GitHub", "Arquitetura de software", "Testes de software", "Inglês técnico");

	private final SubjectRepository subjects;
	private final MaterialRepository materials;

	SubjectService(SubjectRepository subjects, MaterialRepository materials) {
		this.subjects = subjects;
		this.materials = materials;
	}

	@Transactional(readOnly = true)
	public List<SubjectResponse> list(UUID userId) {
		return subjects.findByUserIdOrderByNameAsc(userId).stream().map(Subject::toResponse).toList();
	}

	@Transactional
	public SubjectResponse create(UUID userId, SubjectRequest request) {
		if (subjects.existsByUserIdAndNameIgnoreCase(userId, request.name().trim())) {
			throw duplicate();
		}
		validateLevels(request);
		return subjects.save(new Subject(userId, request)).toResponse();
	}

	@Transactional
	public SubjectResponse update(UUID userId, UUID id, SubjectRequest request) {
		Subject s = require(userId, id);
		if (subjects.existsByUserIdAndNameIgnoreCaseAndIdNot(userId, request.name().trim(), id)) {
			throw duplicate();
		}
		validateLevels(request);
		s.apply(request);
		return s.toResponse();
	}

	/** Remove a disciplina com avaliações, sessões, revisões e materiais. */
	@Transactional
	public void delete(UUID userId, UUID id) {
		subjects.delete(require(userId, id));
	}

	/** Cria as áreas de programação que ainda não existem (nível em branco: o usuário se autoavalia). */
	@Transactional
	public List<SubjectResponse> createProgrammingAreas(UUID userId) {
		int created = 0;
		for (String name : PROGRAMMING_AREAS) {
			if (!subjects.existsByUserIdAndNameIgnoreCase(userId, name)) {
				subjects.save(new Subject(userId,
						new SubjectRequest(name, SubjectKind.PROGRAMMING, null, null, null, null, null, false, null)));
				created++;
			}
		}
		if (created == 0) {
			throw ApiException.conflict("AREAS_EXIST", "As áreas de programação já foram criadas.");
		}
		return list(userId);
	}

	@Transactional(readOnly = true)
	public List<MaterialResponse> materials(UUID userId) {
		return materials.findByUserIdOrderByCreatedAtAsc(userId).stream().map(Material::toResponse).toList();
	}

	@Transactional
	public MaterialResponse createMaterial(UUID userId, MaterialRequest request) {
		requireForReference(userId, request.subjectId());
		return materials.save(new Material(userId, request)).toResponse();
	}

	@Transactional
	public MaterialResponse updateMaterial(UUID userId, UUID id, MaterialRequest request) {
		requireForReference(userId, request.subjectId());
		Material m = materials.findByIdAndUserId(id, userId).orElseThrow(SubjectService::materialNotFound);
		m.apply(request);
		return m.toResponse();
	}

	@Transactional
	public void deleteMaterial(UUID userId, UUID id) {
		materials.delete(materials.findByIdAndUserId(id, userId).orElseThrow(SubjectService::materialNotFound));
	}

	Subject require(UUID userId, UUID id) {
		return subjects.findByIdAndUserId(id, userId)
			.orElseThrow(() -> ApiException.notFound("SUBJECT_NOT_FOUND", "Disciplina não encontrada."));
	}

	/** Para campos de outra entidade: disciplina inexistente ou alheia é erro de validação (400). */
	Subject requireForReference(UUID userId, UUID id) {
		return subjects.findByIdAndUserId(id, userId)
			.orElseThrow(() -> ApiException.badRequest("SUBJECT_NOT_FOUND", "Disciplina não encontrada."));
	}

	Map<UUID, Subject> byId(UUID userId) {
		return subjects.findByUserIdOrderByNameAsc(userId)
			.stream()
			.collect(Collectors.toMap(Subject::getId, Function.identity()));
	}

	private static void validateLevels(SubjectRequest r) {
		if (r.level() != null && r.targetLevel() != null && r.targetLevel() < r.level()) {
			throw ApiException.badRequest("TARGET_BELOW_LEVEL", "O nível desejado deve ser igual ou maior que o atual.");
		}
	}

	private static ApiException duplicate() {
		return ApiException.conflict("SUBJECT_EXISTS", "Já existe uma disciplina com esse nome.");
	}

	private static ApiException materialNotFound() {
		return ApiException.notFound("MATERIAL_NOT_FOUND", "Material não encontrado.");
	}
}
