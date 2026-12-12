import { Hono } from 'hono';
import type { AppContext, Env } from '../lib/http';
import { ApiError, json } from '../lib/http';
import { addDays, addMonths, firstDay, lastDay, monthOf } from '../lib/dates';
import { fromCents } from '../lib/money';
import { localDate, mondayOf, userZone } from '../lib/life';
import { requireAuth } from './auth';
import { summary, txBetween } from './finance';
import { journalEntries, sleepBetween, workoutsBetween } from './life';
import { sessionsBetweenWithSubjects } from './studies';
import { exportTasks } from './tasks';

/** Relatórios: tendências semanais, finanças por categoria e padrões entre hábitos (versão Java). */

type App = Hono<{ Bindings: Env; Variables: { userId: string } }>;

const MIN_DAYS_PER_GROUP = 5;
const GOOD_SLEEP_HUNDREDTHS = 700;
const MAX_CATEGORIES = 8;

/** Média com 2 casas (HALF_UP, como o BigDecimal da versão Java). */
const mean = (xs: number[]) => Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 100 + 1e-9) / 100;

function intParam(c: AppContext, name: string, fallback: number): number {
  const raw = c.req.query(name);
  if (raw === undefined || raw === '') return fallback;
  if (!/^-?\d{1,9}$/.test(raw)) throw ApiError.badRequest('INVALID_PARAMETER', `Parâmetro inválido: ${name}.`);
  return Number(raw);
}

interface Daily {
  tasksDone: Map<string, number>; studyMinutes: Map<string, number>; workouts: Map<string, number>;
  sleep: Map<string, number>; mood: Map<string, number>; energy: Map<string, number>;
}

const bump = (m: Map<string, number>, k: string, n: number) => m.set(k, (m.get(k) ?? 0) + n);

async function daily(c: AppContext, tz: string, today: string, from: string, to: string): Promise<Daily> {
  const db = c.env.DB;
  const userId = c.get('userId');
  const d: Daily = { tasksDone: new Map(), studyMinutes: new Map(), workouts: new Map(), sleep: new Map(),
    mood: new Map(), energy: new Map() };
  for (const t of await exportTasks(db, userId, today)) {
    if (!t.completedAt) continue;
    const day = localDate(t.completedAt, tz);
    if (day >= from && day <= to) bump(d.tasksDone, day, 1);
  }
  for (const s of await sessionsBetweenWithSubjects(db, userId, from, to)) bump(d.studyMinutes, s.date, s.minutes);
  for (const w of await workoutsBetween(db, userId, from, to)) bump(d.workouts, w.day, 1);
  for (const s of await sleepBetween(db, userId, from, to)) d.sleep.set(s.day, s.hours); // centésimos
  const moods = new Map<string, number[]>();
  const energies = new Map<string, number[]>();
  for (const e of await journalEntries(db, userId, from, to)) {
    if (e.mood !== null) moods.set(e.day, [...(moods.get(e.day) ?? []), e.mood]);
    if (e.energy !== null) energies.set(e.day, [...(energies.get(e.day) ?? []), e.energy]);
  }
  moods.forEach((v, k) => d.mood.set(k, mean(v)));
  energies.forEach((v, k) => d.energy.set(k, mean(v)));
  return d;
}

export async function trends(c: AppContext, weeks: number) {
  if (weeks < 4 || weeks > 26) throw ApiError.badRequest('INVALID_RANGE', 'Escolha entre 4 e 26 semanas.');
  const tz = await userZone(c.env.DB, c.get('userId'));
  const today = localDate(new Date().toISOString(), tz);
  const current = mondayOf(today);
  const from = addDays(current, -7 * (weeks - 1));
  const d = await daily(c, tz, today, from, today);
  // Lançamentos são agrupados por vencimento; pagamentos podem cair no mês seguinte ao vencimento.
  const txs = (await txBetween(c, firstDay(addMonths(monthOf(from), -1)), lastDay(monthOf(today))))
    .filter((t) => t.paid_date !== null && t.paid_date >= from && t.paid_date <= today);
  const points = [];
  for (let w = from; w <= current; w = addDays(w, 7)) {
    const end = addDays(w, 6);
    const inWeek = (x: string) => x >= w && x <= end;
    const total = (m: Map<string, number>) => [...m].filter(([k]) => inWeek(k)).reduce((a, [, v]) => a + v, 0);
    const avg = (m: Map<string, number>, scale = 1) => {
      const xs = [...m].filter(([k]) => inWeek(k)).map(([, v]) => v / scale);
      return xs.length === 0 ? null : mean(xs);
    };
    const paid = (kind: string) => fromCents(txs.filter((t) => t.kind === kind && inWeek(t.paid_date!))
      .reduce((a, t) => a + (t.paid_cents ?? t.amount_cents), 0));
    points.push({ weekStart: w, tasksCompleted: total(d.tasksDone), studyMinutes: total(d.studyMinutes),
      workouts: total(d.workouts), avgSleepHours: avg(d.sleep, 100), avgMood: avg(d.mood), avgEnergy: avg(d.energy),
      expensesPaid: paid('EXPENSE'), incomeReceived: paid('INCOME') });
  }
  return { from, to: today, weeks: points };
}

async function financeReport(c: AppContext, months: number) {
  if (months < 3 || months > 12) throw ApiError.badRequest('INVALID_RANGE', 'Escolha entre 3 e 12 meses.');
  const tz = await userZone(c.env.DB, c.get('userId'));
  const last = monthOf(localDate(new Date().toISOString(), tz));
  const list: string[] = [];
  const expenses: number[] = [];
  const incomes: number[] = [];
  const byCategory = new Map<string, number[]>(); // centavos
  for (let i = months - 1; i >= 0; i--) {
    const m = addMonths(last, -i);
    const idx = list.length;
    list.push(m);
    const s = await summary(c, m);
    expenses.push(s.expense.total);
    incomes.push(s.income.total);
    for (const cat of s.byCategory) {
      if (!byCategory.has(cat.name)) byCategory.set(cat.name, new Array(months).fill(0));
      byCategory.get(cat.name)![idx] = Math.round(cat.total * 100);
    }
  }
  let series = [...byCategory].map(([category, values]) => ({ category, values,
    total: values.reduce((a, b) => a + b, 0) }))
    .sort((a, b) => b.total - a.total);
  if (series.length > MAX_CATEGORIES) {
    const rest = new Array(months).fill(0);
    for (const s of series.slice(MAX_CATEGORIES - 1)) s.values.forEach((v, i) => { rest[i] += v; });
    series = [...series.slice(0, MAX_CATEGORIES - 1),
      { category: 'Outras', values: rest, total: rest.reduce((a, b) => a + b, 0) }];
  }
  return { months: list, expenses, incomes, categories: series.map((s) => ({ category: s.category,
    values: s.values.map((v) => fromCents(v)), total: fromCents(s.total) })) };
}

export async function patterns(c: AppContext, days: number) {
  if (days < 30 || days > 365) throw ApiError.badRequest('INVALID_RANGE', 'Escolha entre 30 e 365 dias.');
  const tz = await userZone(c.env.DB, c.get('userId'));
  const today = localDate(new Date().toISOString(), tz);
  const from = addDays(today, -(days - 1));
  const d = await daily(c, tz, today, from, today);
  const allDays: string[] = [];
  for (let x = from; x <= today; x = addDays(x, 1)) allDays.push(x);
  const workout = (x: string) => d.workouts.has(x);
  const sleptWell = (x: string) => d.sleep.get(x)! >= GOOD_SLEEP_HUNDREDTHS;
  const intersect = (a: Map<string, number>, b: Map<string, number>) => [...a.keys()].filter((k) => b.has(k));
  const found: unknown[] = [];
  const insufficient: string[] = [];
  const compare = (key: string, title: string, metric: string, set: string[], cond: (x: string) => boolean,
    yes: string, no: string, value: (x: string) => number) => {
    const a: number[] = [];
    const b: number[] = [];
    for (const x of set) (cond(x) ? a : b).push(value(x));
    if (a.length < MIN_DAYS_PER_GROUP || b.length < MIN_DAYS_PER_GROUP) {
      insufficient.push(`${title}: ${a.length} dia(s) ${yes} e ${b.length} dia(s) ${no} — são necessários `
        + `${MIN_DAYS_PER_GROUP} em cada.`);
      return;
    }
    const avgA = mean(a);
    const avgB = mean(b);
    found.push({ key, title, metric, withCondition: { label: yes, days: a.length, average: avgA },
      withoutCondition: { label: no, days: b.length, average: avgB }, difference: Math.round((avgA - avgB) * 100) / 100 });
  };
  const tasks = (x: string) => d.tasksDone.get(x) ?? 0;
  compare('mood_workout', 'Humor em dias com treino × sem treino', 'humor (1–5)', [...d.mood.keys()], workout,
    'com treino', 'sem treino', (x) => d.mood.get(x)!);
  compare('mood_sleep', 'Humor depois de dormir 7 h ou mais × menos de 7 h', 'humor (1–5)', intersect(d.mood, d.sleep),
    sleptWell, '7 h ou mais', 'menos de 7 h', (x) => d.mood.get(x)!);
  compare('energy_sleep', 'Energia depois de dormir 7 h ou mais × menos de 7 h', 'energia (1–5)',
    intersect(d.energy, d.sleep), sleptWell, '7 h ou mais', 'menos de 7 h', (x) => d.energy.get(x)!);
  compare('tasks_sleep', 'Tarefas concluídas depois de dormir 7 h ou mais × menos de 7 h', 'tarefas por dia',
    [...d.sleep.keys()], sleptWell, '7 h ou mais', 'menos de 7 h', tasks);
  compare('tasks_workout', 'Tarefas concluídas em dias com treino × sem treino', 'tarefas por dia', allDays, workout,
    'com treino', 'sem treino', tasks);
  return { from, to: today, minDaysPerGroup: MIN_DAYS_PER_GROUP, found, insufficient,
    note: 'Associações observadas nos seus registros, não relações de causa. Outros fatores podem explicar as diferenças.' };
}

export function registerReportRoutes(app: App) {
  app.use('/api/reports/*', requireAuth);
  app.get('/api/reports/trends', async (c) => json(await trends(c, intParam(c, 'weeks', 12))));
  app.get('/api/reports/finance', async (c) => json(await financeReport(c, intParam(c, 'months', 6))));
  app.get('/api/reports/patterns', async (c) => json(await patterns(c, intParam(c, 'days', 90))));
}
