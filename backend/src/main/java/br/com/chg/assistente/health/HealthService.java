package br.com.chg.assistente.health;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import br.com.chg.assistente.health.HealthDtos.Overview;
import br.com.chg.assistente.health.HealthDtos.Settings;
import br.com.chg.assistente.health.HealthDtos.SettingsRequest;
import br.com.chg.assistente.health.HealthDtos.SleepRequest;
import br.com.chg.assistente.health.HealthDtos.SleepResponse;
import br.com.chg.assistente.health.HealthDtos.WeekPoint;
import br.com.chg.assistente.health.HealthDtos.WorkoutRequest;
import br.com.chg.assistente.health.HealthDtos.WorkoutResponse;
import br.com.chg.assistente.shared.domain.DateRange;
import br.com.chg.assistente.shared.web.ApiException;
import br.com.chg.assistente.users.UserService;

/**
 * Registro leve de treinos e sono. Metas são opcionais e o sistema só mostra números; não há cobrança, sequência
 * quebrada nem alerta por falta de registro.
 */
@Service
public class HealthService {

	static final int WEEKS = 8;

	private final HealthSettingsRepository settings;
	private final WorkoutRepository workouts;
	private final SleepLogRepository sleep;
	private final UserService users;

	HealthService(HealthSettingsRepository settings, WorkoutRepository workouts, SleepLogRepository sleep,
			UserService users) {
		this.settings = settings;
		this.workouts = workouts;
		this.sleep = sleep;
		this.users = users;
	}

	@Transactional(readOnly = true)
	public Settings settings(UUID userId) {
		return settings.findById(userId)
			.map(s -> new Settings(s.getWeeklyWorkoutTarget(), s.getSleepTargetHours()))
			.orElse(new Settings(null, null));
	}

	@Transactional
	public Settings saveSettings(UUID userId, SettingsRequest request) {
		HealthSettings s = settings.findById(userId).orElseGet(() -> settings.save(new HealthSettings(userId)));
		s.apply(request.weeklyWorkoutTarget(), request.sleepTargetHours());
		return new Settings(s.getWeeklyWorkoutTarget(), s.getSleepTargetHours());
	}

	@Transactional(readOnly = true)
	public List<WorkoutResponse> workouts(UUID userId, LocalDate from, LocalDate to) {
		LocalDate today = users.today(userId);
		DateRange range = DateRange.of(from == null ? today.minusDays(29) : from, to == null ? today : to, 366);
		return workouts.findByUserIdAndDayBetweenOrderByDayDescCreatedAtDesc(userId, range.from(), range.to())
			.stream()
			.map(Workout::toResponse)
			.toList();
	}

	@Transactional
	public WorkoutResponse createWorkout(UUID userId, WorkoutRequest request) {
		return workouts.save(new Workout(userId, request, pastOrToday(userId, request.date()))).toResponse();
	}

	@Transactional
	public WorkoutResponse updateWorkout(UUID userId, UUID id, WorkoutRequest request) {
		Workout w = workouts.findByIdAndUserId(id, userId).orElseThrow(HealthService::workoutNotFound);
		w.apply(request, pastOrToday(userId, request.date()));
		return w.toResponse();
	}

	@Transactional
	public void deleteWorkout(UUID userId, UUID id) {
		workouts.delete(workouts.findByIdAndUserId(id, userId).orElseThrow(HealthService::workoutNotFound));
	}

	@Transactional(readOnly = true)
	public List<SleepResponse> sleep(UUID userId, LocalDate from, LocalDate to) {
		LocalDate today = users.today(userId);
		DateRange range = DateRange.of(from == null ? today.minusDays(29) : from, to == null ? today : to, 366);
		return sleep.findByUserIdAndDayBetweenOrderByDayDesc(userId, range.from(), range.to())
			.stream()
			.map(SleepLog::toResponse)
			.toList();
	}

	/** Registra ou substitui a noite do dia (uma por data). */
	@Transactional
	public SleepResponse saveSleep(UUID userId, SleepRequest request) {
		LocalDate day = pastOrToday(userId, request.date());
		SleepLog log = sleep.findByUserIdAndDay(userId, day).orElseGet(() -> new SleepLog(userId, day));
		log.apply(request);
		return sleep.save(log).toResponse();
	}

	@Transactional
	public void deleteSleep(UUID userId, UUID id) {
		sleep.delete(sleep.findByIdAndUserId(id, userId)
			.orElseThrow(() -> ApiException.notFound("SLEEP_NOT_FOUND", "Registro de sono não encontrado.")));
	}

	@Transactional(readOnly = true)
	public Overview overview(UUID userId) {
		LocalDate today = users.today(userId);
		LocalDate weekStart = today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
		LocalDate first = weekStart.minusWeeks(WEEKS - 1L);
		List<Workout> ws = workouts.findByUserIdAndDayBetweenOrderByDayDescCreatedAtDesc(userId, first, today);
		List<SleepLog> ss = sleep.findByUserIdAndDayBetweenOrderByDayDesc(userId, first, today);

		List<WeekPoint> weeks = new ArrayList<>();
		for (LocalDate w = first; !w.isAfter(weekStart); w = w.plusWeeks(1)) {
			LocalDate start = w;
			LocalDate end = w.plusDays(6);
			List<Workout> inWeek = ws.stream().filter(x -> within(x.getDay(), start, end)).toList();
			weeks.add(new WeekPoint(w, inWeek.size(), inWeek.stream().mapToInt(Workout::getMinutes).sum(),
					average(ss.stream().filter(x -> within(x.getDay(), start, end)).toList())));
		}
		List<SleepLog> last7 = ss.stream().filter(x -> !x.getDay().isBefore(today.minusDays(6))).toList();
		WeekPoint current = weeks.getLast();
		return new Overview(settings(userId), weekStart, current.workouts(), current.minutes(), average(last7),
				last7.size(), weeks, ws.stream().limit(5).map(Workout::toResponse).toList(),
				ss.stream().limit(7).map(SleepLog::toResponse).toList());
	}

	List<Workout> allWorkouts(UUID userId) {
		return workouts.findByUserIdOrderByDayDesc(userId);
	}

	List<SleepLog> allSleep(UUID userId) {
		return sleep.findByUserIdOrderByDayDesc(userId);
	}

	private static boolean within(LocalDate d, LocalDate from, LocalDate to) {
		return !d.isBefore(from) && !d.isAfter(to);
	}

	static BigDecimal average(List<SleepLog> list) {
		if (list.isEmpty()) {
			return null;
		}
		BigDecimal sum = list.stream().map(SleepLog::getHours).reduce(BigDecimal.ZERO, BigDecimal::add);
		return sum.divide(BigDecimal.valueOf(list.size()), 1, RoundingMode.HALF_UP);
	}

	private LocalDate pastOrToday(UUID userId, LocalDate date) {
		LocalDate today = users.today(userId);
		LocalDate d = date == null ? today : date;
		if (d.isAfter(today)) {
			throw ApiException.badRequest("FUTURE_DATE", "Registre só o que já aconteceu.");
		}
		return d;
	}

	private static ApiException workoutNotFound() {
		return ApiException.notFound("WORKOUT_NOT_FOUND", "Treino não encontrado.");
	}
}
