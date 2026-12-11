import { Hono } from 'hono';
import type { AppContext, Env } from '../lib/http';
import { ApiError, json } from '../lib/http';
import { addDays, firstDay, lastDay, monthOf } from '../lib/dates';
import { fromCents } from '../lib/money';
import { localDate, maskHas, mondayOf, queryDate, userZone, WEEKDAYS } from '../lib/life';
import type { Weekday } from '../lib/life';
import { durationMinutes, listHabits, occurrences } from './agenda';
import { requireAuth } from './auth';
import { summary, txBetween } from './finance';
import type { TxRow } from './finance';
import { listGoals } from './goals';
import { journalEntries, listDecisions, sleepBetween, workoutsBetween } from './life';
import { sessionsBetweenWithSubjects } from './studies';
import { exportTasks } from './tasks';
import type { TaskResponse } from './tasks';

/** Revisão semanal/mensal: um retrato do período a partir de todos os módulos (versão Java). */

type App = Hono<{ Bindings: Env; Variables: { userId: string } }>;
type Period = 'WEEK' | 'MONTH';

export function periodRange(period: Period, date: string): [string, string] {
  if (period === 'WEEK') {
    const from = mondayOf(date);
    return [from, addDays(from, 6)];
  }
  return [firstDay(monthOf(date)), lastDay(monthOf(date))];
}

const within = (d: string, from: string, to: string) => d >= from && d <= to;

/** Lançamentos com vencimento nos meses do período (como a lista mensal de finanças). */
async function txOfMonths(c: AppContext, from: string, to: string): Promise<TxRow[]> {
  return txBetween(c, firstDay(monthOf(from)), lastDay(monthOf(to)));
}

/** Soma do que foi efetivamente pago/recebido dentro do período, em centavos. */
export const sumPaid = (txs: TxRow[], kind: string, from: string, to: string) => txs
  .filter((t) => t.kind === kind && t.paid_date !== null && within(t.paid_date, from, to))
  .reduce((a, t) => a + (t.paid_cents ?? t.amount_cents), 0);

const tasksDoneBetween = (all: TaskResponse[], tz: string, from: string, to: string) => all.filter((t) =>
  t.status === 'DONE' && t.completedAt && within(localDate(t.completedAt, tz), from, to));

export function habitRate(h: { name: string; days: Weekday[]; checks: string[] }, from: string, until: string,
  today: string) {
  const mask = h.days.reduce((m, d) => m | (1 << WEEKDAYS.indexOf(d)), 0);
  const checks = new Set(h.checks);
  let scheduled = 0;
  let done = 0;
  for (let d = from; d <= until; d = addDays(d, 1)) {
    if (!maskHas(mask, d)) continue;
    const checked = checks.has(d);
    if (d === today && !checked) continue; // o dia ainda não acabou
    scheduled++;
    if (checked) done++;
  }
  return { name: h.name, scheduled, done, percent: scheduled === 0 ? null : Math.round((100 * done) / scheduled) };
}

const avg1 = (values: (number | null)[]) => {
  const xs = values.filter((x): x is number => x !== null);
  return xs.length === 0 ? null : Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10;
};
const plural = (n: number, one: string, many: string) => `${n}${n === 1 ? one : many}`;

export async function review(c: AppContext, period: Period, date: string | null) {
  const db = c.env.DB;
  const userId = c.get('userId');
  const tz = await userZone(db, userId);
  const today = localDate(new Date().toISOString(), tz);
  const ref = date ?? today;
  if (ref > today) throw ApiError.badRequest('FUTURE_PERIOD', 'Só é possível revisar períodos que já começaram.');
  const [from, to] = periodRange(period, ref);
  const inProgress = today <= to;

  const allTasks = await exportTasks(db, userId, today);
  const done = tasksDoneBetween(allTasks, tz, from, to);
  const tasks = {
    completed: done.length, completedTitles: done.slice(0, 15).map((t) => t.title),
    created: allTasks.filter((t) => t.createdAt && within(localDate(t.createdAt, tz), from, to)).length,
    overdueNow: allTasks.filter((t) => t.overdue).length, openNow: allTasks.filter((t) => t.status === 'OPEN').length,
  };

  const until = inProgress ? today : to;
  const habits = (await listHabits(db, userId, from, to, false)).map((h) => habitRate(h, from, until, today));

  const occ = await occurrences(db, userId, from, to);
  const agenda = { events: occ.length, eventMinutes: occ.reduce((a, o) => a + durationMinutes(o), 0) };

  const txs = await txOfMonths(c, from, to);
  const overdueBills = txs.filter((t) => t.paid_date === null && t.due_date < today).length;
  let incomeMonthTotal: number | null = null;
  let expensesMonthTotal: number | null = null;
  if (period === 'MONTH') {
    const s = await summary(c, monthOf(from));
    incomeMonthTotal = s.income.total;
    expensesMonthTotal = s.expense.total;
  }
  const money = { incomeReceived: fromCents(sumPaid(txs, 'INCOME', from, to)),
    expensesPaid: fromCents(sumPaid(txs, 'EXPENSE', from, to)), incomeMonthTotal, expensesMonthTotal, overdueBills };

  const sessions = await sessionsBetweenWithSubjects(db, userId, from, to);
  const studies = { sessions: sessions.length, minutes: sessions.reduce((a, s) => a + s.minutes, 0),
    subjects: [...new Set(sessions.map((s) => s.subjectName))] };

  const workouts = await workoutsBetween(db, userId, from, to);
  const sleep = await sleepBetween(db, userId, from, to);
  const health = { workouts: workouts.length, workoutMinutes: workouts.reduce((a, w) => a + w.minutes, 0),
    nightsLogged: sleep.length,
    avgSleepHours: sleep.length === 0 ? null : Math.round(sleep.reduce((a, s) => a + s.hours, 0) / sleep.length) / 100 };

  const entries = await journalEntries(db, userId, from, to);
  const mood = { entries: entries.length, avgMood: avg1(entries.map((e) => e.mood)),
    avgEnergy: avg1(entries.map((e) => e.energy)) };

  const allDecisions = await listDecisions(db, userId, today, null);
  const decisions = {
    decided: allDecisions.filter((d) => d.decidedOn && within(d.decidedOn, from, to)).length,
    reviewed: allDecisions.filter((d) => d.status === 'REVIEWED' && d.reviewDate && within(d.reviewDate, from, to)).length,
    reviewDueNow: allDecisions.filter((d) => d.reviewDue).length,
  };

  const active = await listGoals(db, userId, null, 'ACTIVE');
  const goals = { active: active.length, withoutPlan: active.filter((g) => !g.hasPlan).length,
    pastDeadline: active.filter((g) => g.deadline !== null && g.deadline < today).length };

  // Período anterior, para comparação.
  const [pf, pt] = periodRange(period, addDays(from, -1));
  const prevSessions = await sessionsBetweenWithSubjects(db, userId, pf, pt);
  const previous = {
    from: pf, to: pt, tasksCompleted: tasksDoneBetween(allTasks, tz, pf, pt).length,
    studyMinutes: prevSessions.reduce((a, s) => a + s.minutes, 0),
    workouts: (await workoutsBetween(db, userId, pf, pt)).length,
    expensesPaid: fromCents(sumPaid(await txOfMonths(c, pf, pt), 'EXPENSE', pf, pt)),
  };

  const attention: string[] = [];
  if (tasks.overdueNow > 0) attention.push(`${plural(tasks.overdueNow, ' tarefa atrasada', ' tarefas atrasadas')} agora.`);
  if (tasks.created - tasks.completed >= 5) {
    attention.push(`Entraram ${tasks.created} tarefas e saíram ${tasks.completed}: a lista está crescendo mais rápido do que anda.`);
  }
  for (const r of habits) {
    if (r.percent !== null && r.percent < 50 && r.scheduled >= 3) {
      attention.push(`Hábito "${r.name}" cumprido em ${r.done} de ${r.scheduled} dias programados.`);
    }
  }
  if (overdueBills > 0) {
    attention.push(`${plural(overdueBills, ' conta vencida', ' contas vencidas')} sem pagamento registrado.`);
  }
  if (expensesMonthTotal !== null && incomeMonthTotal !== null && incomeMonthTotal > 0
    && expensesMonthTotal > incomeMonthTotal) {
    attention.push('Despesas do mês (pagas + a pagar) superam as receitas registradas.');
  }
  if (goals.withoutPlan > 0) {
    attention.push(plural(goals.withoutPlan, ' objetivo ativo sem plano.', ' objetivos ativos sem plano.'));
  }
  if (goals.pastDeadline > 0) {
    attention.push(plural(goals.pastDeadline, ' objetivo passou do prazo.', ' objetivos passaram do prazo.'));
  }
  if (decisions.reviewDueNow > 0) {
    attention.push(plural(decisions.reviewDueNow, ' decisão aguardando revisão.', ' decisões aguardando revisão.'));
  }

  return { period, from, to, inProgress, tasks, habits, agenda, money, studies, health, mood, decisions, goals,
    previous, attention };
}

export function registerReviewRoutes(app: App) {
  app.use('/api/reviews', requireAuth);
  app.get('/api/reviews', async (c) => {
    const period = c.req.query('period') || 'WEEK';
    if (period !== 'WEEK' && period !== 'MONTH') {
      throw ApiError.badRequest('INVALID_PARAMETER', 'Parâmetro inválido: period.');
    }
    return json(await review(c, period, queryDate(c, 'date')));
  });
}
