package br.com.chg.assistente.habits;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import br.com.chg.assistente.shared.domain.DateRange;
import br.com.chg.assistente.shared.domain.Weekdays;
import br.com.chg.assistente.shared.web.ApiException;
import br.com.chg.assistente.users.UserService;

@Service
public class HabitService {

	private final HabitRepository habits;
	private final HabitCheckRepository checks;
	private final UserService users;
	private final Clock clock;

	public HabitService(HabitRepository habits, HabitCheckRepository checks, UserService users, Clock clock) {
		this.habits = habits;
		this.checks = checks;
		this.users = users;
		this.clock = clock;
	}

	/**
	 * Hábitos com as marcações do intervalo pedido (para a grade) e estatísticas das últimas 4 semanas.
	 */
	@Transactional(readOnly = true)
	public List<HabitResponse> list(UUID userId, LocalDate from, LocalDate to, boolean includeArchived) {
		LocalDate today = users.today(userId);
		ZoneId zone = users.zone(userId);
		DateRange range = DateRange.of(from == null ? today.minusDays(6) : from, to == null ? today : to, 62);
		List<Habit> list = habits.findByUserIdOrderByCreatedAtAsc(userId)
			.stream()
			.filter(h -> includeArchived || !h.isArchived())
			.toList();
		if (list.isEmpty()) {
			return List.of();
		}
		LocalDate statsFrom = today.minusDays(HabitStats.WINDOW_DAYS + 366L);
		LocalDate loadFrom = range.from().isBefore(statsFrom) ? range.from() : statsFrom;
		LocalDate loadTo = range.to().isAfter(today) ? range.to() : today;
		Map<UUID, Set<LocalDate>> byHabit = checks
			.findInRange(list.stream().map(Habit::getId).toList(), loadFrom, loadTo)
			.stream()
			.collect(Collectors.groupingBy(HabitCheck::habitId,
					Collectors.mapping(HabitCheck::day, Collectors.toSet())));
		return list.stream().map(h -> {
			Set<LocalDate> all = byHabit.getOrDefault(h.getId(), Set.of());
			List<LocalDate> inRange = all.stream().filter(range::contains).sorted().toList();
			return new HabitResponse(h.getId(), h.getName(), h.getDescription(), Weekdays.fromMask(h.getDaysMask()),
					h.isArchived(), inRange, h.isScheduledOn(today.getDayOfWeek()), all.contains(today),
					HabitStats.compute(h, all, today, zone));
		}).toList();
	}

	@Transactional
	public HabitResponse create(UUID userId, HabitRequest request) {
		Habit habit = habits.saveAndFlush(new Habit(userId, request));
		return find(userId, habit.getId());
	}

	@Transactional
	public HabitResponse update(UUID userId, UUID habitId, HabitRequest request) {
		Habit habit = require(userId, habitId);
		habit.apply(request);
		habits.flush();
		return find(userId, habitId);
	}

	@Transactional
	public void delete(UUID userId, UUID habitId) {
		habits.delete(require(userId, habitId));
	}

	@Transactional
	public HabitResponse check(UUID userId, UUID habitId, LocalDate day) {
		require(userId, habitId);
		if (day.isAfter(users.today(userId))) {
			throw ApiException.badRequest("FUTURE_DATE", "Não é possível marcar um dia que ainda não aconteceu.");
		}
		HabitCheck.Key key = new HabitCheck.Key(habitId, day);
		if (!checks.existsById(key)) {
			checks.saveAndFlush(new HabitCheck(habitId, day, Instant.now(clock)));
		}
		return find(userId, habitId);
	}

	@Transactional
	public HabitResponse uncheck(UUID userId, UUID habitId, LocalDate day) {
		require(userId, habitId);
		checks.deleteById(new HabitCheck.Key(habitId, day));
		checks.flush();
		return find(userId, habitId);
	}

	private HabitResponse find(UUID userId, UUID habitId) {
		return list(userId, null, null, true).stream()
			.filter(h -> h.id().equals(habitId))
			.findFirst()
			.orElseThrow(() -> ApiException.notFound("HABIT_NOT_FOUND", "Hábito não encontrado."));
	}

	private Habit require(UUID userId, UUID habitId) {
		return habits.findByIdAndUserId(habitId, userId)
			.orElseThrow(() -> ApiException.notFound("HABIT_NOT_FOUND", "Hábito não encontrado."));
	}
}
