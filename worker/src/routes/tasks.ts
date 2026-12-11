import { Hono } from 'hono';
import type { Env } from '../lib/http';
import { ApiError, isUuid, json, newId, noContent, nowIso, pathId, readJson, type AppContext } from '../lib/http';
import { addDays, daysInMonth, isValidDate } from '../lib/dates';
import { Validator } from '../lib/validation';
import { currentUser, requireAuth } from './auth';
import { todayIn } from '../lib/dates';

type App = Hono<{ Bindings: Env; Variables: { userId: string } }>;

export const LIFE_AREAS = ['WORK', 'COLLEGE', 'STUDY', 'TRAINING', 'HEALTH', 'RELATIONSHIP', 'FAMILY', 'FINANCE',
  'CAREER', 'PERSONAL', 'REST'] as const;
const RECURRENCES = ['NONE', 'DAILY', 'WEEKDAYS', 'WEEKLY', 'MONTHLY'] as const;
const VIEWS = ['TODAY', 'UPCOMING', 'OVERDUE', 'NO_DATE', 'OPEN', 'DONE'] as const;
export type TaskView = (typeof VIEWS)[number];
type Recurrence = (typeof RECURRENCES)[number];
export const MAX_DAILY_PRIORITIES = 3;

export interface TaskRow {
  id: string; title: string; notes: string | null; status: string; important: number; urgent: number;
  area: string | null; due_date: string | null; planned_date: string | null; estimate_minutes: number | null;
  recurrence: Recurrence; recurrence_spawned: number; goal_id: string | null; completed_at: string | null;
  created_at: string;
}

export interface TaskInput {
  title: string; notes: string | null; important: boolean; urgent: boolean; area: string | null;
  dueDate: string | null; plannedDate: string | null; estimateMinutes: number | null; recurrence: Recurrence;
  goalId: string | null;
}

/** Matriz de Eisenhower: DO (importante+urgente), PLAN, DELEGATE (urgente, não importante), DROP. */
function quadrant(t: TaskRow): string {
  if (t.important) return t.urgent ? 'DO' : 'PLAN';
  return t.urgent ? 'DELEGATE' : 'DROP';
}

export function taskResponse(t: TaskRow, today: string) {
  const overdue = t.status === 'OPEN' && t.due_date !== null && t.due_date < today;
  return {
    id: t.id, title: t.title, notes: t.notes, status: t.status, important: t.important === 1,
    urgent: t.urgent === 1, quadrant: quadrant(t), area: t.area, dueDate: t.due_date, plannedDate: t.planned_date,
    estimateMinutes: t.estimate_minutes, recurrence: t.recurrence, goalId: t.goal_id, overdue,
    completedAt: t.completed_at, createdAt: t.created_at,
  };
}
export type TaskResponse = ReturnType<typeof taskResponse>;

/** Data que manda na agenda da tarefa: o planejado prevalece sobre o prazo. */
const ref = (t: TaskRow) => t.planned_date ?? t.due_date;

/** Ordem de urgência: data de referência (sem data por último), importância, urgência e criação. */
function agendaOrder(a: TaskRow, b: TaskRow): number {
  const ra = ref(a);
  const rb = ref(b);
  if (ra !== rb) {
    if (ra === null) return 1;
    if (rb === null) return -1;
    return ra < rb ? -1 : 1;
  }
  if (a.important !== b.important) return b.important - a.important;
  if (a.urgent !== b.urgent) return b.urgent - a.urgent;
  return a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0;
}

export function matches(t: TaskRow, view: TaskView, today: string): boolean {
  const r = ref(t);
  switch (view) {
    case 'TODAY':
      return (t.planned_date !== null && t.planned_date <= today) || (t.due_date !== null && t.due_date <= today);
    case 'UPCOMING':
      return r !== null && r > today && !(t.due_date !== null && t.due_date <= today);
    case 'OVERDUE':
      return t.due_date !== null && t.due_date < today;
    case 'NO_DATE':
      return t.due_date === null && t.planned_date === null;
    default:
      return true;
  }
}

/** Próxima ocorrência de uma tarefa recorrente. */
export function nextDate(rec: Recurrence, from: string): string {
  switch (rec) {
    case 'DAILY':
      return addDays(from, 1);
    case 'WEEKLY':
      return addDays(from, 7);
    case 'MONTHLY': {
      const [y, m, d] = from.split('-').map(Number);
      const total = y * 12 + m; // mês seguinte (m é 1..12)
      const ny = Math.floor(total / 12);
      const nm = (total % 12) + 1;
      const day = Math.min(d, daysInMonth(ny, nm));
      return `${String(ny).padStart(4, '0')}-${String(nm).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
    case 'WEEKDAYS': {
      let next = addDays(from, 1);
      for (;;) {
        const dow = new Date(`${next}T00:00:00Z`).getUTCDay();
        if (dow !== 0 && dow !== 6) return next;
        next = addDays(next, 1);
      }
    }
    default:
      return from;
  }
}

export async function userToday(db: D1Database, userId: string): Promise<string> {
  const u = await db.prepare('SELECT timezone FROM users WHERE id = ?').bind(userId).first<{ timezone: string }>();
  if (!u) throw ApiError.unauthorized('ACCOUNT_NOT_FOUND', 'Conta não encontrada. Entre novamente.');
  return todayIn(u.timezone);
}

export async function openTasks(db: D1Database, userId: string): Promise<TaskRow[]> {
  const { results } = await db.prepare("SELECT * FROM tasks WHERE user_id = ? AND status = 'OPEN'")
    .bind(userId).all<TaskRow>();
  return results.sort(agendaOrder);
}

export async function listTasks(db: D1Database, userId: string, today: string, view: TaskView, goalId: string | null) {
  let rows: TaskRow[];
  if (goalId) {
    rows = (await db.prepare('SELECT * FROM tasks WHERE user_id = ? AND goal_id = ? ORDER BY created_at, rowid')
      .bind(userId, goalId).all<TaskRow>()).results;
  } else if (view === 'DONE') {
    rows = (await db.prepare(
      "SELECT * FROM tasks WHERE user_id = ? AND status = 'DONE' ORDER BY completed_at DESC LIMIT 200",
    ).bind(userId).all<TaskRow>()).results;
  } else {
    rows = (await openTasks(db, userId)).filter((t) => matches(t, view, today));
  }
  return rows.map((t) => taskResponse(t, today));
}

async function requireTask(db: D1Database, userId: string, id: string): Promise<TaskRow> {
  const t = await db.prepare('SELECT * FROM tasks WHERE id = ? AND user_id = ?').bind(id, userId).first<TaskRow>();
  if (!t) throw ApiError.notFound('TASK_NOT_FOUND', 'Tarefa não encontrada.');
  return t;
}

export async function getTask(db: D1Database, userId: string, id: string, today: string) {
  return taskResponse(await requireTask(db, userId, id), today);
}

async function validateTask(db: D1Database, userId: string, r: TaskInput) {
  if (r.recurrence !== 'NONE' && r.dueDate === null && r.plannedDate === null) {
    throw ApiError.badRequest('RECURRENCE_NEEDS_DATE', 'Tarefas recorrentes precisam de uma data (prazo ou planejada).');
  }
  if (r.goalId) {
    const g = await db.prepare('SELECT 1 FROM goals WHERE id = ? AND user_id = ?').bind(r.goalId, userId).first();
    if (!g) throw ApiError.badRequest('GOAL_NOT_FOUND', 'Objetivo vinculado não encontrado.');
  }
}

function insertStmt(db: D1Database, userId: string, id: string, r: TaskInput, now: string): D1PreparedStatement {
  return db.prepare(
    `INSERT INTO tasks (id, user_id, title, notes, status, important, urgent, area, due_date, planned_date,
      estimate_minutes, recurrence, goal_id, created_at, updated_at) VALUES (?,?,?,?,'OPEN',?,?,?,?,?,?,?,?,?,?)`,
  ).bind(id, userId, r.title, r.notes, r.important ? 1 : 0, r.urgent ? 1 : 0, r.area, r.dueDate, r.plannedDate,
    r.estimateMinutes, r.recurrence, r.goalId, now, now);
}

export async function createTask(db: D1Database, userId: string, r: TaskInput, today: string) {
  await validateTask(db, userId, r);
  const id = newId();
  await insertStmt(db, userId, id, r, nowIso()).run();
  return getTask(db, userId, id, today);
}

/** Conclui; se for recorrente (e ainda não gerou a próxima), cria a próxima ocorrência. */
export async function completeTask(db: D1Database, userId: string, id: string, today: string) {
  const t = await requireTask(db, userId, id);
  if (t.status !== 'OPEN') throw ApiError.conflict('TASK_NOT_OPEN', 'A tarefa já não está em aberto.');
  const now = nowIso();
  const stmts: D1PreparedStatement[] = [];
  let nextId: string | null = null;
  const spawn = t.recurrence !== 'NONE' && t.recurrence_spawned === 0;
  stmts.push(db.prepare(
    "UPDATE tasks SET status = 'DONE', completed_at = ?, recurrence_spawned = ?, updated_at = ? WHERE id = ?",
  ).bind(now, spawn ? 1 : t.recurrence_spawned, now, id));
  if (spawn) {
    nextId = newId();
    stmts.push(insertStmt(db, userId, nextId, {
      title: t.title, notes: t.notes, important: t.important === 1, urgent: t.urgent === 1, area: t.area,
      dueDate: t.due_date === null ? null : nextDate(t.recurrence, t.due_date),
      plannedDate: t.planned_date === null ? null : nextDate(t.recurrence, t.planned_date),
      estimateMinutes: t.estimate_minutes, recurrence: t.recurrence, goalId: t.goal_id,
    }, now));
  }
  await db.batch(stmts);
  return {
    task: await getTask(db, userId, id, today),
    next: nextId === null ? null : await getTask(db, userId, nextId, today),
  };
}

export async function prioritiesOf(db: D1Database, userId: string, day: string, today: string) {
  const { results } = await db.prepare(
    `SELECT t.* FROM daily_priorities p JOIN tasks t ON t.id = p.task_id
     WHERE p.user_id = ? AND p.day = ? ORDER BY p.rank`,
  ).bind(userId, day).all<TaskRow>();
  return results.map((t) => taskResponse(t, today));
}

export async function completedSince(db: D1Database, userId: string, sinceIso: string, untilIso?: string):
  Promise<number> {
  const row = await db.prepare(
    "SELECT COUNT(*) AS n FROM tasks WHERE user_id = ? AND status = 'DONE' AND completed_at >= ? AND completed_at < ?",
  ).bind(userId, sinceIso, untilIso ?? '9999').first<{ n: number }>();
  return row?.n ?? 0;
}

/** Contagem de tarefas (abertas e concluídas, sem as canceladas) por meta. */
export async function countByGoal(db: D1Database, userId: string, goalIds: string[]):
  Promise<Map<string, { open: number; done: number }>> {
  const out = new Map<string, { open: number; done: number }>();
  if (goalIds.length === 0) return out;
  const { results } = await db.prepare(
    `SELECT goal_id, status, COUNT(*) AS n FROM tasks WHERE user_id = ? AND status <> 'CANCELED'
     AND goal_id IN (${goalIds.map(() => '?').join(',')}) GROUP BY goal_id, status`,
  ).bind(userId, ...goalIds).all<{ goal_id: string; status: string; n: number }>();
  for (const r of results) {
    const cur = out.get(r.goal_id) ?? { open: 0, done: 0 };
    if (r.status === 'DONE') cur.done += r.n;
    else cur.open += r.n;
    out.set(r.goal_id, cur);
  }
  return out;
}

export function readTask(v: Validator): TaskInput {
  const title = v.text('title', { required: 'Descreva a tarefa.', max: 200, maxMsg: 'Máximo de 200 caracteres.' });
  const notes = v.text('notes', { max: 5000, maxMsg: 'Máximo de 5000 caracteres.' });
  const important = v.bool('important');
  const urgent = v.bool('urgent');
  const area = v.oneOf('area', LIFE_AREAS);
  const dueDate = v.date('dueDate');
  const plannedDate = v.date('plannedDate');
  const est = v.raw('estimateMinutes');
  let estimateMinutes: number | null = null;
  if (est !== null && est !== undefined) {
    if (typeof est !== 'number' || !Number.isInteger(est)) v.fail('estimateMinutes', 'Número inválido.');
    else if (est < 1) v.fail('estimateMinutes', 'Estimativa mínima de 1 minuto.');
    else if (est > 1440) v.fail('estimateMinutes', 'Estimativa máxima de 24 horas.');
    else estimateMinutes = est;
  }
  const recurrence = v.oneOf('recurrence', RECURRENCES) ?? 'NONE';
  const goalId = v.uuid('goalId');
  v.done();
  return { title: title!.trim(), notes: notes === null || notes.trim() === '' ? null : notes.trim(), important,
    urgent, area, dueDate, plannedDate, estimateMinutes, recurrence, goalId };
}

function dateQuery(c: AppContext): string | null {
  const d = c.req.query('date');
  if (d === undefined || d === '') return null;
  if (!isValidDate(d)) throw ApiError.badRequest('INVALID_PARAMETER', 'Parâmetro inválido: date.');
  return d;
}

export function registerTaskRoutes(app: App) {
  app.use('/api/tasks', requireAuth);
  app.use('/api/tasks/*', requireAuth);
  const db = (c: AppContext) => c.env.DB;
  const uid = (c: AppContext) => c.get('userId');
  const today = async (c: AppContext) => todayIn((await currentUser(c)).timezone);

  app.get('/api/tasks', async (c) => {
    const view = (c.req.query('view') || 'OPEN') as TaskView;
    if (!VIEWS.includes(view)) throw ApiError.badRequest('INVALID_PARAMETER', 'Parâmetro inválido: view.');
    const goalId = c.req.query('goalId') || null;
    if (goalId && !isUuid(goalId)) throw ApiError.badRequest('INVALID_PARAMETER', 'Parâmetro inválido: goalId.');
    return json(await listTasks(db(c), uid(c), await today(c), view, goalId?.toLowerCase() ?? null));
  });

  app.get('/api/tasks/priorities', async (c) => {
    const t0 = await today(c);
    return json(await prioritiesOf(db(c), uid(c), dateQuery(c) ?? t0, t0));
  });

  /** Substitui as prioridades do dia. Limite de três: foco exige escolha. */
  app.put('/api/tasks/priorities', async (c) => {
    const t0 = await today(c);
    const day = dateQuery(c) ?? t0;
    const v = Validator.of(await readJson(c));
    const raw = v.raw('taskIds');
    if (raw === null || raw === undefined) v.fail('taskIds', 'Informe as tarefas.');
    else if (!Array.isArray(raw)) v.fail('taskIds', 'Valor inválido.');
    else if (raw.length > 10) v.fail('taskIds', 'size must be between 0 and 10');
    else if (raw.some((x) => typeof x !== 'string' || !isUuid(x))) v.fail('taskIds', 'Identificador inválido.');
    v.done();
    const ids = [...new Set((raw as string[]).map((x) => x.toLowerCase()))];
    if (ids.length > MAX_DAILY_PRIORITIES) {
      throw ApiError.badRequest('TOO_MANY_PRIORITIES', 'Escolha no máximo três prioridades. Se tudo é prioridade, nada é.');
    }
    const found = ids.length === 0 ? [] : (await db(c).prepare(
      `SELECT * FROM tasks WHERE user_id = ? AND id IN (${ids.map(() => '?').join(',')})`,
    ).bind(uid(c), ...ids).all<TaskRow>()).results;
    if (found.length !== ids.length) throw ApiError.badRequest('TASK_NOT_FOUND', 'Tarefa não encontrada.');
    // Tarefa já concluída pode continuar na lista do dia (foi prioridade e foi feita); nova entrada só se aberta.
    const current = new Set((await prioritiesOf(db(c), uid(c), day, t0)).map((t) => t.id));
    if (found.some((t) => t.status !== 'OPEN' && !current.has(t.id))) {
      throw ApiError.badRequest('TASK_NOT_OPEN', 'Só tarefas em aberto podem ser prioridade.');
    }
    const insert = db(c).prepare('INSERT INTO daily_priorities (user_id, day, rank, task_id) VALUES (?,?,?,?)');
    await db(c).batch([
      db(c).prepare('DELETE FROM daily_priorities WHERE user_id = ? AND day = ?').bind(uid(c), day),
      ...ids.map((id, i) => insert.bind(uid(c), day, i + 1, id)),
    ]);
    return json(await prioritiesOf(db(c), uid(c), day, t0));
  });

  app.get('/api/tasks/:id', async (c) => json(await getTask(db(c), uid(c), pathId(c), await today(c))));

  app.post('/api/tasks', async (c) => {
    const r = readTask(Validator.of(await readJson(c)));
    return json(await createTask(db(c), uid(c), r, await today(c)), 201);
  });

  app.put('/api/tasks/:id', async (c) => {
    const id = pathId(c);
    const r = readTask(Validator.of(await readJson(c)));
    await validateTask(db(c), uid(c), r);
    await requireTask(db(c), uid(c), id);
    await db(c).prepare(
      `UPDATE tasks SET title = ?, notes = ?, important = ?, urgent = ?, area = ?, due_date = ?, planned_date = ?,
        estimate_minutes = ?, recurrence = ?, goal_id = ?, updated_at = ? WHERE id = ?`,
    ).bind(r.title, r.notes, r.important ? 1 : 0, r.urgent ? 1 : 0, r.area, r.dueDate, r.plannedDate, r.estimateMinutes,
      r.recurrence, r.goalId, nowIso(), id).run();
    return json(await getTask(db(c), uid(c), id, await today(c)));
  });

  app.delete('/api/tasks/:id', async (c) => {
    const id = pathId(c);
    await requireTask(db(c), uid(c), id);
    await db(c).prepare('DELETE FROM tasks WHERE id = ?').bind(id).run();
    return noContent();
  });

  app.post('/api/tasks/:id/complete', async (c) =>
    json(await completeTask(db(c), uid(c), pathId(c), await today(c))));

  app.post('/api/tasks/:id/reopen', async (c) => {
    const id = pathId(c);
    await requireTask(db(c), uid(c), id);
    await db(c).prepare("UPDATE tasks SET status = 'OPEN', completed_at = NULL, updated_at = ? WHERE id = ?")
      .bind(nowIso(), id).run();
    return json(await getTask(db(c), uid(c), id, await today(c)));
  });
}

export async function exportTasks(db: D1Database, userId: string, today: string) {
  const { results } = await db.prepare('SELECT * FROM tasks WHERE user_id = ? ORDER BY created_at, rowid')
    .bind(userId).all<TaskRow>();
  return results.map((t) => taskResponse(t, today));
}
