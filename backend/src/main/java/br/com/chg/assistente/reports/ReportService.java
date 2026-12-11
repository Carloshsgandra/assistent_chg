package br.com.chg.assistente.reports;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Predicate;
import java.util.function.ToDoubleFunction;

import org.springframework.stereotype.Service;

import br.com.chg.assistente.finance.FinKind;
import br.com.chg.assistente.finance.FinanceDtos.CategorySpend;
import br.com.chg.assistente.finance.FinanceDtos.Summary;
import br.com.chg.assistente.finance.FinanceDtos.TransactionResponse;
import br.com.chg.assistente.finance.FinanceSummaryService;
import br.com.chg.assistente.finance.TransactionService;
import br.com.chg.assistente.health.HealthDtos.SleepResponse;
import br.com.chg.assistente.health.HealthDtos.WorkoutResponse;
import br.com.chg.assistente.health.HealthService;
import br.com.chg.assistente.journal.JournalDtos.EntryResponse;
import br.com.chg.assistente.journal.JournalService;
import br.com.chg.assistente.reports.ReportDtos.CategorySeries;
import br.com.chg.assistente.reports.ReportDtos.FinanceReport;
import br.com.chg.assistente.reports.ReportDtos.Group;
import br.com.chg.assistente.reports.ReportDtos.Pattern;
import br.com.chg.assistente.reports.ReportDtos.Patterns;
import br.com.chg.assistente.reports.ReportDtos.Trends;
import br.com.chg.assistente.reports.ReportDtos.WeekPoint;
import br.com.chg.assistente.shared.web.ApiException;
import br.com.chg.assistente.studies.SessionService;
import br.com.chg.assistente.studies.StudyDtos.SessionResponse;
import br.com.chg.assistente.tasks.TaskResponse;
import br.com.chg.assistente.tasks.TaskService;
import br.com.chg.assistente.users.UserService;

/**
 * Relatórios e padrões calculados de forma determinística sobre os registros do usuário. Nada é estimado: semanas
 * ou grupos sem registro ficam vazios, e padrões só aparecem com amostra mínima.
 */
@Service
public class ReportService {

	static final int MIN_DAYS_PER_GROUP = 5;
	static final BigDecimal GOOD_SLEEP = new BigDecimal("7");
	private static final int MAX_CATEGORIES = 8;

	private final UserService users;
	private final TaskService tasks;
	private final SessionService studies;
	private final HealthService health;
	private final JournalService journal;
	private final TransactionService transactions;
	private final FinanceSummaryService finance;

	ReportService(UserService users, TaskService tasks, SessionService studies, HealthService health,
			JournalService journal, TransactionService transactions, FinanceSummaryService finance) {
		this.users = users;
		this.tasks = tasks;
		this.studies = studies;
		this.health = health;
		this.journal = journal;
		this.transactions = transactions;
		this.finance = finance;
	}

	public Trends trends(UUID userId, int weeks) {
		if (weeks < 4 || weeks > 26) {
			throw ApiException.badRequest("INVALID_RANGE", "Escolha entre 4 e 26 semanas.");
		}
		LocalDate today = users.today(userId);
		LocalDate current = today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
		LocalDate from = current.minusWeeks(weeks - 1L);
		Daily d = daily(userId, from, today);
		List<TransactionResponse> txs = paidBetween(userId, from, today);

		List<WeekPoint> points = new ArrayList<>();
		for (LocalDate w = from; !w.isAfter(current); w = w.plusWeeks(1)) {
			LocalDate start = w;
			LocalDate end = w.plusDays(6);
			Predicate<LocalDate> in = x -> !x.isBefore(start) && !x.isAfter(end);
			int done = d.tasksDone.entrySet().stream().filter(e -> in.test(e.getKey())).mapToInt(Map.Entry::getValue).sum();
			int minutes = d.studyMinutes.entrySet().stream().filter(e -> in.test(e.getKey())).mapToInt(Map.Entry::getValue).sum();
			int workouts = d.workouts.entrySet().stream().filter(e -> in.test(e.getKey())).mapToInt(Map.Entry::getValue).sum();
			points.add(new WeekPoint(start, done, minutes, workouts, avg(d.sleep, in), avg(d.mood, in), avg(d.energy, in),
					sum(txs, FinKind.EXPENSE, in), sum(txs, FinKind.INCOME, in)));
		}
		return new Trends(from, today, points);
	}

	public FinanceReport finance(UUID userId, int months) {
		if (months < 3 || months > 12) {
			throw ApiException.badRequest("INVALID_RANGE", "Escolha entre 3 e 12 meses.");
		}
		YearMonth last = YearMonth.from(users.today(userId));
		List<YearMonth> list = new ArrayList<>();
		List<BigDecimal> expenses = new ArrayList<>();
		List<BigDecimal> incomes = new ArrayList<>();
		Map<String, BigDecimal[]> byCategory = new LinkedHashMap<>();
		for (int i = months - 1; i >= 0; i--) {
			YearMonth m = last.minusMonths(i);
			int idx = list.size();
			list.add(m);
			Summary s = finance.summary(userId, m);
			expenses.add(s.expense().total());
			incomes.add(s.income().total());
			for (CategorySpend c : s.byCategory()) {
				byCategory.computeIfAbsent(c.name(), k -> zeros(months))[idx] = c.total();
			}
		}
		List<CategorySeries> series = byCategory.entrySet().stream()
			.map(e -> new CategorySeries(e.getKey(), List.of(e.getValue()), total(e.getValue())))
			.sorted(Comparator.comparing(CategorySeries::total).reversed())
			.toList();
		if (series.size() > MAX_CATEGORIES) {
			BigDecimal[] rest = zeros(months);
			for (CategorySeries s : series.subList(MAX_CATEGORIES - 1, series.size())) {
				for (int i = 0; i < months; i++) {
					rest[i] = rest[i].add(s.values().get(i));
				}
			}
			List<CategorySeries> top = new ArrayList<>(series.subList(0, MAX_CATEGORIES - 1));
			top.add(new CategorySeries("Outras", List.of(rest), total(rest)));
			series = top;
		}
		return new FinanceReport(list, expenses, incomes, series);
	}

	public Patterns patterns(UUID userId, int days) {
		if (days < 30 || days > 365) {
			throw ApiException.badRequest("INVALID_RANGE", "Escolha entre 30 e 365 dias.");
		}
		LocalDate today = users.today(userId);
		LocalDate from = today.minusDays(days - 1L);
		Daily d = daily(userId, from, today);
		Set<LocalDate> allDays = new HashSet<>();
		for (LocalDate x = from; !x.isAfter(today); x = x.plusDays(1)) {
			allDays.add(x);
		}
		Predicate<LocalDate> workout = x -> d.workouts.containsKey(x);
		Predicate<LocalDate> sleptWell = x -> d.sleep.get(x).compareTo(GOOD_SLEEP) >= 0;

		List<Pattern> found = new ArrayList<>();
		List<String> insufficient = new ArrayList<>();
		compare("mood_workout", "Humor em dias com treino × sem treino", "humor (1–5)", d.mood.keySet(), workout,
				"com treino", "sem treino", x -> d.mood.get(x).doubleValue(), found, insufficient);
		Set<LocalDate> moodAndSleep = intersect(d.mood.keySet(), d.sleep.keySet());
		compare("mood_sleep", "Humor depois de dormir 7 h ou mais × menos de 7 h", "humor (1–5)", moodAndSleep,
				sleptWell, "7 h ou mais", "menos de 7 h", x -> d.mood.get(x).doubleValue(), found, insufficient);
		Set<LocalDate> energyAndSleep = intersect(d.energy.keySet(), d.sleep.keySet());
		compare("energy_sleep", "Energia depois de dormir 7 h ou mais × menos de 7 h", "energia (1–5)", energyAndSleep,
				sleptWell, "7 h ou mais", "menos de 7 h", x -> d.energy.get(x).doubleValue(), found, insufficient);
		compare("tasks_sleep", "Tarefas concluídas depois de dormir 7 h ou mais × menos de 7 h", "tarefas por dia",
				d.sleep.keySet(), sleptWell, "7 h ou mais", "menos de 7 h", x -> d.tasksDone.getOrDefault(x, 0),
				found, insufficient);
		compare("tasks_workout", "Tarefas concluídas em dias com treino × sem treino", "tarefas por dia", allDays,
				workout, "com treino", "sem treino", x -> d.tasksDone.getOrDefault(x, 0), found, insufficient);
		return new Patterns(from, today, MIN_DAYS_PER_GROUP, found, insufficient,
				"Associações observadas nos seus registros, não relações de causa. Outros fatores podem explicar as diferenças.");
	}

	private static void compare(String key, String title, String metric, Set<LocalDate> days,
			Predicate<LocalDate> condition, String yes, String no, ToDoubleFunction<LocalDate> value,
			List<Pattern> found, List<String> insufficient) {
		List<Double> a = new ArrayList<>();
		List<Double> b = new ArrayList<>();
		for (LocalDate x : days) {
			(condition.test(x) ? a : b).add(value.applyAsDouble(x));
		}
		if (a.size() < MIN_DAYS_PER_GROUP || b.size() < MIN_DAYS_PER_GROUP) {
			insufficient.add(title + ": " + a.size() + " dia(s) " + yes + " e " + b.size() + " dia(s) " + no
					+ " — são necessários " + MIN_DAYS_PER_GROUP + " em cada.");
			return;
		}
		BigDecimal avgA = mean(a);
		BigDecimal avgB = mean(b);
		found.add(new Pattern(key, title, metric, new Group(yes, a.size(), avgA), new Group(no, b.size(), avgB),
				avgA.subtract(avgB)));
	}

	/** Agregados por dia no fuso do usuário. */
	private Daily daily(UUID userId, LocalDate from, LocalDate to) {
		ZoneId zone = users.zone(userId);
		Daily d = new Daily();
		for (TaskResponse t : tasks.all(userId)) {
			if (t.completedAt() != null) {
				LocalDate day = t.completedAt().atZone(zone).toLocalDate();
				if (!day.isBefore(from) && !day.isAfter(to)) {
					d.tasksDone.merge(day, 1, Integer::sum);
				}
			}
		}
		for (SessionResponse s : studies.list(userId, from, to, null)) {
			d.studyMinutes.merge(s.date(), s.minutes(), Integer::sum);
		}
		for (WorkoutResponse w : health.workouts(userId, from, to)) {
			d.workouts.merge(w.date(), 1, Integer::sum);
		}
		for (SleepResponse s : health.sleep(userId, from, to)) {
			d.sleep.put(s.date(), s.hours());
		}
		Map<LocalDate, List<Integer>> moods = new HashMap<>();
		Map<LocalDate, List<Integer>> energies = new HashMap<>();
		for (EntryResponse e : journal.list(userId, from, to, null, null)) {
			if (e.mood() != null) {
				moods.computeIfAbsent(e.date(), k -> new ArrayList<>()).add(e.mood());
			}
			if (e.energy() != null) {
				energies.computeIfAbsent(e.date(), k -> new ArrayList<>()).add(e.energy());
			}
		}
		moods.forEach((k, v) -> d.mood.put(k, mean(v.stream().map(Integer::doubleValue).toList())));
		energies.forEach((k, v) -> d.energy.put(k, mean(v.stream().map(Integer::doubleValue).toList())));
		return d;
	}

	private List<TransactionResponse> paidBetween(UUID userId, LocalDate from, LocalDate to) {
		List<TransactionResponse> out = new ArrayList<>();
		// Lançamentos são agrupados por vencimento; pagamentos podem cair no mês seguinte ao vencimento.
		for (YearMonth m = YearMonth.from(from).minusMonths(1); !m.isAfter(YearMonth.from(to)); m = m.plusMonths(1)) {
			transactions.list(userId, m, null, null, null).stream()
				.filter(t -> t.paidDate() != null && !t.paidDate().isBefore(from) && !t.paidDate().isAfter(to))
				.forEach(out::add);
		}
		return out;
	}

	private static BigDecimal sum(List<TransactionResponse> txs, FinKind kind, Predicate<LocalDate> in) {
		return txs.stream()
			.filter(t -> t.kind() == kind && in.test(t.paidDate()))
			.map(t -> t.paidAmount() != null ? t.paidAmount() : t.amount())
			.reduce(BigDecimal.ZERO, BigDecimal::add);
	}

	private static BigDecimal avg(Map<LocalDate, BigDecimal> values, Predicate<LocalDate> in) {
		List<Double> list = values.entrySet().stream().filter(e -> in.test(e.getKey()))
			.map(e -> e.getValue().doubleValue()).toList();
		return list.isEmpty() ? null : mean(list);
	}

	private static BigDecimal mean(List<Double> values) {
		return BigDecimal.valueOf(values.stream().mapToDouble(Double::doubleValue).average().orElse(0))
			.setScale(2, RoundingMode.HALF_UP);
	}

	private static Set<LocalDate> intersect(Set<LocalDate> a, Set<LocalDate> b) {
		Set<LocalDate> out = new HashSet<>(a);
		out.retainAll(b);
		return out;
	}

	private static BigDecimal[] zeros(int n) {
		BigDecimal[] arr = new BigDecimal[n];
		java.util.Arrays.fill(arr, BigDecimal.ZERO);
		return arr;
	}

	private static BigDecimal total(BigDecimal[] values) {
		BigDecimal t = BigDecimal.ZERO;
		for (BigDecimal v : values) {
			t = t.add(v);
		}
		return t;
	}

	private static final class Daily {
		final Map<LocalDate, Integer> tasksDone = new HashMap<>();
		final Map<LocalDate, Integer> studyMinutes = new HashMap<>();
		final Map<LocalDate, Integer> workouts = new HashMap<>();
		final Map<LocalDate, BigDecimal> sleep = new HashMap<>();
		final Map<LocalDate, BigDecimal> mood = new HashMap<>();
		final Map<LocalDate, BigDecimal> energy = new HashMap<>();
	}
}
