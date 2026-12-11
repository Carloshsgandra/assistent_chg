package br.com.chg.assistente.career;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import br.com.chg.assistente.career.CareerDtos.EntryKind;
import br.com.chg.assistente.career.CareerDtos.EntryRequest;
import br.com.chg.assistente.career.CareerDtos.EntryResponse;
import br.com.chg.assistente.career.CareerDtos.EntryStatus;
import br.com.chg.assistente.career.CareerDtos.LevelPoint;
import br.com.chg.assistente.career.CareerDtos.Overview;
import br.com.chg.assistente.career.CareerDtos.SalaryKind;
import br.com.chg.assistente.career.CareerDtos.SalaryRequest;
import br.com.chg.assistente.career.CareerDtos.SalaryResponse;
import br.com.chg.assistente.career.CareerDtos.SkillRequest;
import br.com.chg.assistente.career.CareerDtos.SkillResponse;
import br.com.chg.assistente.shared.web.ApiException;
import br.com.chg.assistente.users.UserService;

/** Competências, histórico profissional/portfólio e salário. */
@Service
public class CareerService {

	private final SkillRepository skills;
	private final SkillLevelRepository levels;
	private final CareerEntryRepository entries;
	private final SalaryRecordRepository salaries;
	private final UserService users;

	CareerService(SkillRepository skills, SkillLevelRepository levels, CareerEntryRepository entries,
			SalaryRecordRepository salaries, UserService users) {
		this.skills = skills;
		this.levels = levels;
		this.entries = entries;
		this.salaries = salaries;
		this.users = users;
	}

	@Transactional(readOnly = true)
	public List<SkillResponse> skills(UUID userId) {
		List<Skill> list = skills.findByUserIdOrderByNameAsc(userId);
		Map<UUID, List<LevelPoint>> history = levels
			.findBySkillIdInOrderByDayAscCreatedAtAsc(list.stream().map(Skill::getId).toList())
			.stream()
			.collect(Collectors.groupingBy(SkillLevel::getSkillId,
					Collectors.mapping(l -> new LevelPoint(l.getDay(), l.getLevel()), Collectors.toList())));
		return list.stream().map(s -> toResponse(s, history.getOrDefault(s.getId(), List.of()))).toList();
	}

	@Transactional
	public SkillResponse createSkill(UUID userId, SkillRequest request) {
		if (skills.existsByUserIdAndNameIgnoreCase(userId, request.name().trim())) {
			throw duplicateSkill();
		}
		LocalDate today = users.today(userId);
		Skill s = skills.save(new Skill(userId, request, today));
		levels.save(new SkillLevel(s.getId(), today, s.getLevel()));
		return one(userId, s.getId());
	}

	/** Mudar o nível registra um novo ponto no histórico de autoavaliação. */
	@Transactional
	public SkillResponse updateSkill(UUID userId, UUID id, SkillRequest request) {
		Skill s = requireSkill(userId, id);
		if (skills.existsByUserIdAndNameIgnoreCaseAndIdNot(userId, request.name().trim(), id)) {
			throw duplicateSkill();
		}
		LocalDate today = users.today(userId);
		if (s.apply(request, today)) {
			levels.save(new SkillLevel(s.getId(), today, s.getLevel()));
		}
		return one(userId, id);
	}

	@Transactional
	public void deleteSkill(UUID userId, UUID id) {
		skills.delete(requireSkill(userId, id));
	}

	@Transactional(readOnly = true)
	public List<EntryResponse> entries(UUID userId, EntryKind kind) {
		return entries.findByUserIdOrderByCreatedAtDesc(userId)
			.stream()
			.filter(e -> kind == null || e.getKind() == kind)
			.sorted(Comparator.comparing(CareerEntry::getStartDate, Comparator.nullsLast(Comparator.reverseOrder())))
			.map(CareerEntry::toResponse)
			.toList();
	}

	@Transactional
	public EntryResponse createEntry(UUID userId, EntryRequest request) {
		validate(request);
		return entries.save(new CareerEntry(userId, request)).toResponse();
	}

	@Transactional
	public EntryResponse updateEntry(UUID userId, UUID id, EntryRequest request) {
		validate(request);
		CareerEntry e = requireEntry(userId, id);
		e.apply(request);
		return e.toResponse();
	}

	@Transactional
	public void deleteEntry(UUID userId, UUID id) {
		entries.delete(requireEntry(userId, id));
	}

	@Transactional(readOnly = true)
	public List<SalaryResponse> salaries(UUID userId) {
		return salaries.findByUserIdOrderByDayDescCreatedAtDesc(userId).stream().map(SalaryRecord::toResponse).toList();
	}

	@Transactional
	public SalaryResponse createSalary(UUID userId, SalaryRequest request) {
		return salaries.save(new SalaryRecord(userId, request)).toResponse();
	}

	@Transactional
	public SalaryResponse updateSalary(UUID userId, UUID id, SalaryRequest request) {
		SalaryRecord r = requireSalary(userId, id);
		r.apply(request);
		return r.toResponse();
	}

	@Transactional
	public void deleteSalary(UUID userId, UUID id) {
		salaries.delete(requireSalary(userId, id));
	}

	@Transactional(readOnly = true)
	public Overview overview(UUID userId) {
		List<SkillResponse> all = skills(userId);
		List<SkillResponse> gaps = all.stream()
			.filter(s -> s.targetLevel() > s.level())
			.sorted(Comparator.comparingInt((SkillResponse s) -> s.targetLevel() - s.level()).reversed()
				.thenComparing(SkillResponse::name))
			.limit(5)
			.toList();
		List<CareerEntry> es = entries.findByUserIdOrderByCreatedAtDesc(userId);
		LocalDate today = users.today(userId);
		List<SalaryRecord> sal = salaries.findByUserIdOrderByDayDescCreatedAtDesc(userId);
		SalaryResponse current = latest(sal, SalaryKind.ACTUAL, today);
		SalaryResponse target = latest(sal, SalaryKind.TARGET, null);
		BigDecimal gap = current == null || target == null ? null : target.amount().subtract(current.amount());
		return new Overview(all.size(), (int) all.stream().filter(s -> s.level() >= s.targetLevel()).count(), gaps,
				count(es, EntryKind.PROJECT, EntryStatus.DONE), count(es, EntryKind.CERTIFICATION, EntryStatus.DONE),
				(int) es.stream().filter(CareerEntry::isPortfolio).count(),
				es.stream().filter(e -> e.getStatus() == EntryStatus.IN_PROGRESS).map(CareerEntry::toResponse).toList(),
				current, target, gap);
	}

	/** Registro mais recente do tipo; para o salário atual ignora valores com data futura. */
	private static SalaryResponse latest(List<SalaryRecord> list, SalaryKind kind, LocalDate notAfter) {
		return list.stream()
			.filter(r -> r.getKind() == kind && (notAfter == null || !r.getDay().isAfter(notAfter)))
			.findFirst()
			.map(SalaryRecord::toResponse)
			.orElse(null);
	}

	private static int count(List<CareerEntry> list, EntryKind kind, EntryStatus status) {
		return (int) list.stream().filter(e -> e.getKind() == kind && e.getStatus() == status).count();
	}

	private SkillResponse one(UUID userId, UUID id) {
		return skills(userId).stream().filter(s -> s.id().equals(id)).findFirst().orElseThrow();
	}

	private static SkillResponse toResponse(Skill s, List<LevelPoint> history) {
		return new SkillResponse(s.getId(), s.getName(), s.getKind(), s.getLevel(), s.getTargetLevel(),
				s.getAssessedOn(), s.getNotes(), history);
	}

	private static void validate(EntryRequest r) {
		if (r.startDate() != null && r.endDate() != null && r.endDate().isBefore(r.startDate())) {
			throw ApiException.badRequest("END_BEFORE_START", "A data final deve ser igual ou posterior à inicial.");
		}
	}

	private Skill requireSkill(UUID userId, UUID id) {
		return skills.findByIdAndUserId(id, userId)
			.orElseThrow(() -> ApiException.notFound("SKILL_NOT_FOUND", "Competência não encontrada."));
	}

	private CareerEntry requireEntry(UUID userId, UUID id) {
		return entries.findByIdAndUserId(id, userId)
			.orElseThrow(() -> ApiException.notFound("ENTRY_NOT_FOUND", "Registro não encontrado."));
	}

	private SalaryRecord requireSalary(UUID userId, UUID id) {
		return salaries.findByIdAndUserId(id, userId)
			.orElseThrow(() -> ApiException.notFound("SALARY_NOT_FOUND", "Registro de salário não encontrado."));
	}

	private static ApiException duplicateSkill() {
		return ApiException.conflict("SKILL_EXISTS", "Já existe uma competência com esse nome.");
	}
}
