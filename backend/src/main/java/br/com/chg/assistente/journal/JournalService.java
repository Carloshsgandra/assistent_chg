package br.com.chg.assistente.journal;

import java.time.LocalDate;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.TreeMap;
import java.util.UUID;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import br.com.chg.assistente.journal.JournalDtos.EntryKind;
import br.com.chg.assistente.journal.JournalDtos.EntryRequest;
import br.com.chg.assistente.journal.JournalDtos.EntryResponse;
import br.com.chg.assistente.journal.JournalDtos.Insights;
import br.com.chg.assistente.journal.JournalDtos.MoodPoint;
import br.com.chg.assistente.shared.domain.DateRange;
import br.com.chg.assistente.shared.web.ApiException;
import br.com.chg.assistente.users.UserService;

/** Diário pessoal: texto livre, tipo e, opcionalmente, humor e energia. */
@Service
public class JournalService {

	private final JournalRepository entries;
	private final UserService users;

	JournalService(JournalRepository entries, UserService users) {
		this.entries = entries;
		this.users = users;
	}

	/** Sem período, devolve os últimos 90 dias. Busca simples por texto (título/conteúdo), sem índice full-text. */
	@Transactional(readOnly = true)
	public List<EntryResponse> list(UUID userId, LocalDate from, LocalDate to, EntryKind kind, String q) {
		LocalDate today = users.today(userId);
		DateRange range = DateRange.of(from == null ? today.minusDays(89) : from, to == null ? today : to, 3660);
		String needle = q == null || q.isBlank() ? null : q.strip().toLowerCase(Locale.ROOT);
		return entries.findByUserIdAndDayBetweenOrderByDayDescCreatedAtDesc(userId, range.from(), range.to())
			.stream()
			.filter(e -> kind == null || e.getKind() == kind)
			.filter(e -> needle == null || e.getContent().toLowerCase(Locale.ROOT).contains(needle)
					|| (e.getTitle() != null && e.getTitle().toLowerCase(Locale.ROOT).contains(needle)))
			.map(JournalEntry::toResponse)
			.toList();
	}

	@Transactional
	public EntryResponse create(UUID userId, EntryRequest request) {
		return entries.save(new JournalEntry(userId, request, date(userId, request.date()))).toResponse();
	}

	@Transactional
	public EntryResponse update(UUID userId, UUID id, EntryRequest request) {
		JournalEntry e = require(userId, id);
		e.apply(request, date(userId, request.date()));
		return e.toResponse();
	}

	@Transactional
	public void delete(UUID userId, UUID id) {
		entries.delete(require(userId, id));
	}

	@Transactional(readOnly = true)
	public Insights insights(UUID userId) {
		LocalDate today = users.today(userId);
		List<JournalEntry> list = entries.findByUserIdAndDayBetweenOrderByDayDescCreatedAtDesc(userId,
				today.minusDays(29), today);
		Map<LocalDate, List<JournalEntry>> byDay = list.stream()
			.collect(Collectors.groupingBy(JournalEntry::getDay, TreeMap::new, Collectors.toList()));
		List<MoodPoint> days = byDay.entrySet()
			.stream()
			.map(d -> new MoodPoint(d.getKey(), avg(d.getValue(), JournalEntry::getMood),
					avg(d.getValue(), JournalEntry::getEnergy)))
			.filter(p -> p.mood() != null || p.energy() != null)
			.toList();
		return new Insights(list.size(), avg(list, JournalEntry::getMood), avg(list, JournalEntry::getEnergy), days);
	}

	List<EntryResponse> all(UUID userId) {
		return entries.findByUserIdOrderByDayDescCreatedAtDesc(userId).stream().map(JournalEntry::toResponse).toList();
	}

	private static Double avg(List<JournalEntry> list, java.util.function.Function<JournalEntry, Integer> f) {
		var stats = list.stream().map(f).filter(Objects::nonNull).mapToInt(Integer::intValue).summaryStatistics();
		return stats.getCount() == 0 ? null : Math.round(stats.getAverage() * 10) / 10.0;
	}

	private LocalDate date(UUID userId, LocalDate date) {
		LocalDate today = users.today(userId);
		LocalDate d = date == null ? today : date;
		if (d.isAfter(today)) {
			throw ApiException.badRequest("FUTURE_DATE", "O diário registra o que já aconteceu.");
		}
		return d;
	}

	private JournalEntry require(UUID userId, UUID id) {
		return entries.findByIdAndUserId(id, userId)
			.orElseThrow(() -> ApiException.notFound("ENTRY_NOT_FOUND", "Registro não encontrado."));
	}
}
