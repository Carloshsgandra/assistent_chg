import { Hono } from 'hono';
import type { AppContext, Env } from '../lib/http';
import { json, userContext } from '../lib/http';
import { addDays, monthOf } from '../lib/dates';
import { requireAuth } from './auth';
import { summary } from './finance';
import { listGoals } from './goals';
import { completedSince, listTasks, prioritiesOf, userToday, type TaskResponse } from './tasks';
import { durationMinutes, listHabits, occurrences, travelMinutes } from './agenda';
import { listDecisions } from './life';
import { assessmentsOf, ASSESSMENT_SOON_DAYS, pendingReviews } from './studies';

type App = Hono<{ Bindings: Env; Variables: { userId: string } }>;

/** Acima disso o dia provavelmente não cabe: compromissos, deslocamentos registrados e tarefas, sem descanso. */
export const OVERLOAD_MINUTES = 10 * 60;
const LIST_LIMIT = 8;
const DUE_SOON_DAYS = 3;

export interface Alert { code: string; severity: 'INFO' | 'WARNING'; message: string; link: string }
interface Load {
  eventMinutes: number; travelMinutes: number; taskMinutes: number; tasksWithoutEstimate: number; totalMinutes: number;
}

export function load(eventMinutes: number, dayTasks: TaskResponse[], travelMinutes = 0): Load {
  const taskMinutes = dayTasks.reduce((s, t) => s + (t.estimateMinutes ?? 0), 0);
  const tasksWithoutEstimate = dayTasks.filter((t) => t.estimateMinutes === null).length;
  return { eventMinutes, travelMinutes, taskMinutes, tasksWithoutEstimate,
    totalMinutes: eventMinutes + travelMinutes + taskMinutes };
}

function formatHours(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, '0')}`;
}

export function baseAlerts(today: string, overdue: number, open: number, priorities: number, l: Load,
  goals: { hasPlan: boolean; deadline: string | null }[]): Alert[] {
  const alerts: Alert[] = [];
  if (overdue > 0) {
    alerts.push({ code: 'OVERDUE_TASKS', severity: 'WARNING',
      message: `${overdue === 1 ? '1 tarefa está atrasada' : `${overdue} tarefas estão atrasadas`}. Faça, reagende ou descarte — não deixe acumulando.`,
      link: '/tarefas?visao=OVERDUE' });
  }
  if (l.totalMinutes > OVERLOAD_MINUTES) {
    alerts.push({ code: 'OVERLOADED_DAY', severity: 'WARNING',
      message: `Seu dia soma ${formatHours(l.totalMinutes)} entre compromissos e tarefas estimadas. Isso não cabe com descanso: corte ou adie algo.`,
      link: '/tarefas?visao=TODAY' });
  }
  if (priorities === 0 && open > 0) {
    alerts.push({ code: 'NO_PRIORITIES', severity: 'INFO',
      message: 'Nenhuma prioridade definida para hoje. Escolha até três tarefas que realmente importam.',
      link: '/tarefas?visao=TODAY' });
  }
  const withoutPlan = goals.filter((g) => !g.hasPlan).length;
  if (withoutPlan > 0) {
    alerts.push({ code: 'GOALS_WITHOUT_PLAN', severity: 'WARNING',
      message: `${withoutPlan === 1 ? '1 objetivo não tem' : `${withoutPlan} objetivos não têm`} etapas nem tarefas. Sem ação concreta, é só um desejo.`,
      link: '/metas' });
  }
  const late = goals.filter((g) => g.deadline !== null && g.deadline < today).length;
  if (late > 0) {
    alerts.push({ code: 'GOALS_PAST_DEADLINE', severity: 'WARNING',
      message: `${late === 1 ? '1 objetivo passou' : `${late} objetivos passaram`} do prazo ainda ativos. Revise: ajustar o prazo ou encerrar é melhor que ignorar.`,
      link: '/metas' });
  }
  return alerts;
}

/** Contas vencidas, contas que vencem em até 3 dias e categorias acima do limite do mês. */
async function financeAlerts(c: AppContext, today: string): Promise<Alert[]> {
  const alerts: Alert[] = [];
  const { results } = await c.env.DB.prepare(
    "SELECT due_date FROM fin_transactions WHERE user_id = ? AND kind = 'EXPENSE' AND paid_date IS NULL AND due_date <= ?",
  ).bind(c.get('userId'), addDays(today, DUE_SOON_DAYS)).all<{ due_date: string }>();
  const overdue = results.filter((t) => t.due_date < today).length;
  const soon = results.length - overdue;
  if (overdue > 0) {
    alerts.push({ code: 'BILLS_OVERDUE', severity: 'WARNING',
      message: `${overdue === 1 ? '1 conta venceu' : `${overdue} contas venceram`} sem pagamento registrado. Pague ou atualize o lançamento.`,
      link: '/financas?aba=lancamentos' });
  }
  if (soon > 0) {
    alerts.push({ code: 'BILLS_DUE_SOON', severity: 'INFO',
      message: `${soon === 1 ? '1 conta vence' : `${soon} contas vencem`} nos próximos ${DUE_SOON_DAYS} dias.`,
      link: '/financas' });
  }
  const s = await summary(c, monthOf(today));
  const over = s.byCategory.filter((x) => x.over);
  if (over.length > 0) {
    alerts.push({ code: 'BUDGET_EXCEEDED', severity: 'WARNING',
      message: `${over.length === 1 ? `A categoria ${over[0].name} passou` : `${over.length} categorias passaram`} do limite do mês (considerando o previsto).`,
      link: '/financas' });
  }
  return alerts;
}

/** Provas/trabalhos próximos ou atrasados e revisões de estudo pendentes. */
async function studyAlerts(db: D1Database, userId: string, today: string): Promise<Alert[]> {
  const alerts: Alert[] = [];
  const open = (await assessmentsOf(db, userId))
    .filter((a) => !a.done && a.due_date <= addDays(today, ASSESSMENT_SOON_DAYS));
  const late = open.filter((a) => a.due_date < today).length;
  const soon = open.length - late;
  if (soon > 0) {
    const next = open.find((a) => a.due_date >= today)!;
    alerts.push({ code: 'ASSESSMENTS_SOON', severity: 'WARNING',
      message: soon === 1 ? `“${next.title}” é em até ${ASSESSMENT_SOON_DAYS} dias.`
        : `${soon} provas/trabalhos nos próximos ${ASSESSMENT_SOON_DAYS} dias.`,
      link: '/estudos?aba=avaliacoes' });
  }
  if (late > 0) {
    alerts.push({ code: 'ASSESSMENTS_LATE', severity: 'INFO',
      message: `${late}${late === 1 ? ' avaliação passou' : ' avaliações passaram'} da data sem ser marcada como feita. Registre a nota ou marque como entregue.`,
      link: '/estudos?aba=avaliacoes' });
  }
  const due = (await pendingReviews(db, userId, today)).length;
  if (due > 0) {
    alerts.push({ code: 'REVIEWS_DUE', severity: 'INFO',
      message: due === 1 ? '1 revisão de estudo pendente.' : `${due} revisões de estudo pendentes.`, link: '/estudos' });
  }
  return alerts;
}

/** Decisões que chegaram à data de revisão. */
async function decisionAlerts(db: D1Database, userId: string, today: string): Promise<Alert[]> {
  const due = (await listDecisions(db, userId, today, null)).filter((d) => d.reviewDue).length;
  if (due === 0) return [];
  return [{ code: 'DECISIONS_TO_REVIEW', severity: 'INFO',
    message: `${due === 1 ? '1 decisão chegou' : `${due} decisões chegaram`} à data de revisão. Registre o que aconteceu e o que aprendeu.`,
    link: '/decisoes' }];
}

/** Visão do dia montada só com dados registrados. */
export async function dashboard(env: Env, userId: string) {
  const db = env.DB;
  const c = userContext(env, userId);
  const today = await userToday(db, userId);
  const [priorities, todayTasks, overdue, open, goals] = await Promise.all([
    prioritiesOf(db, userId, today, today),
    listTasks(db, userId, today, 'TODAY', null),
    listTasks(db, userId, today, 'OVERDUE', null),
    listTasks(db, userId, today, 'OPEN', null),
    listGoals(db, userId, null, 'ACTIVE'),
  ]);
  const events = await occurrences(db, userId, today, today);
  const habitList = await listHabits(db, userId, today, today, false);
  const consistencies = habitList.map((h) => h.stats.consistency).filter((x): x is number => x !== null);
  const habitConsistency = consistencies.length === 0 ? null
    : Math.round(consistencies.reduce((a, b) => a + b, 0) / consistencies.length);
  const priorityIds = new Set(priorities.map((p) => p.id));
  const others = todayTasks.filter((t) => !priorityIds.has(t.id));
  const l = load(events.reduce((a, o) => a + durationMinutes(o), 0), [...priorities, ...others],
    events.reduce((a, o) => a + travelMinutes(o), 0));
  const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const alerts = baseAlerts(today, overdue.length, open.length, priorities.length, l, goals);
  alerts.push(...await financeAlerts(c, today));
  alerts.push(...await studyAlerts(db, userId, today));
  alerts.push(...await decisionAlerts(db, userId, today));
  return {
    date: today,
    events,
    priorities,
    todayTasks: others.slice(0, LIST_LIMIT),
    todayTasksTotal: others.length,
    overdueTasks: overdue.slice(0, 5),
    overdueTotal: overdue.length,
    habits: habitList.filter((h) => h.scheduledToday)
      .map((h) => ({ id: h.id, name: h.name, done: h.doneToday, streak: h.stats.streak })),
    goals: goals.slice(0, 6).map((g) => ({ id: g.id, title: g.title, category: g.category, progress: g.progress,
      hasPlan: g.hasPlan, deadline: g.deadline, imageId: g.imageId })),
    load: l,
    week: { tasksCompleted: await completedSince(db, userId, since), habitConsistency, openTasks: open.length },
    alerts,
  };
}

export function registerDashboardRoutes(app: App) {
  app.get('/api/dashboard', requireAuth, async (c) => json(await dashboard(c.env, c.get('userId'))));
}
