import { Hono } from 'hono';
import type { AppContext, Env } from '../lib/http';
import { ApiError, json, newId, noContent, nowIso, pathId, readJson } from '../lib/http';
import { fromCents } from '../lib/money';
import { Validator, clean } from '../lib/validation';
import { requireAuth } from './auth';
import { deleteImage, storeImage } from './images';
import { countByGoal } from './tasks';

type App = Hono<{ Bindings: Env; Variables: { userId: string } }>;

const CATEGORIES = ['CAREER', 'EDUCATION', 'MONEY', 'HEALTH', 'RELATIONSHIP', 'FAMILY', 'EXPERIENCES',
  'PERSONAL_GROWTH', 'POSSESSIONS', 'PROJECTS'] as const;
const STATUSES = ['ACTIVE', 'ACHIEVED', 'ABANDONED'] as const;
const MAX_MILESTONES = 50;

interface GoalRow {
  id: string; user_id: string; title: string; description: string | null; motivation: string | null;
  category: (typeof CATEGORIES)[number]; target_year: number; target_quarter: number | null; deadline: string | null;
  metric_unit: string | null; metric_start: number | null; metric_current: number | null;
  metric_target: number | null; status: string; image_id: string | null; created_at: string;
}
interface MilestoneRow {
  id: string; goal_id: string; title: string; due_date: string | null; done_at: string | null; position: number;
}

/** Progresso em %: pela métrica quando definida; senão pela fração de etapas concluídas; null sem como medir. */
export function progress(g: Pick<GoalRow, 'metric_start' | 'metric_current' | 'metric_target'>,
  milestones: Pick<MilestoneRow, 'done_at'>[]): { progress: number | null; source: string } {
  if (g.metric_target !== null && g.metric_current !== null) {
    const start = g.metric_start ?? 0;
    const span = g.metric_target - start;
    if (span === 0) return { progress: g.metric_current === g.metric_target ? 100 : 0, source: 'METRIC' };
    // Mesmo arredondamento da versão Java: razão com 4 casas (meio para cima) e depois inteiro.
    const ratio = roundHalfUp(((g.metric_current - start) / span) * 10000) / 10000;
    const pct = roundHalfUp(ratio * 100);
    return { progress: Math.max(0, Math.min(100, pct)), source: 'METRIC' };
  }
  if (milestones.length > 0) {
    const done = milestones.filter((m) => m.done_at !== null).length;
    return { progress: Math.round((done * 100) / milestones.length), source: 'MILESTONES' };
  }
  return { progress: null, source: 'NONE' };
}

function roundHalfUp(x: number): number {
  // Corrige ruído de ponto flutuante (ex.: 12.4999999) antes de arredondar, longe de zero.
  const y = Math.round(x * 1e6) / 1e6;
  return Math.sign(y) * Math.floor(Math.abs(y) + 0.5);
}

function goalResponse(g: GoalRow, milestones: MilestoneRow[], counts: { open: number; done: number }) {
  const ms = milestones.map((m) => ({ id: m.id, title: m.title, dueDate: m.due_date, done: m.done_at !== null,
    doneAt: m.done_at }));
  const p = progress(g, milestones);
  return {
    id: g.id, title: g.title, description: g.description, motivation: g.motivation, category: g.category,
    targetYear: g.target_year, targetQuarter: g.target_quarter, deadline: g.deadline, metricUnit: g.metric_unit,
    metricStart: fromCents(g.metric_start), metricCurrent: fromCents(g.metric_current),
    metricTarget: fromCents(g.metric_target), status: g.status, imageId: g.image_id, progress: p.progress,
    progressSource: p.source, milestones: ms, openTasks: counts.open, doneTasks: counts.done,
    // "Plano" = ao menos uma etapa ou tarefa vinculada. Sem isso é desejo, não meta.
    hasPlan: ms.length > 0 || counts.open + counts.done > 0, createdAt: g.created_at,
  };
}
export type GoalResponse = ReturnType<typeof goalResponse>;

async function milestonesOf(db: D1Database, goalIds: string[]): Promise<Map<string, MilestoneRow[]>> {
  const out = new Map<string, MilestoneRow[]>();
  if (goalIds.length === 0) return out;
  const { results } = await db.prepare(
    `SELECT * FROM goal_milestones WHERE goal_id IN (${goalIds.map(() => '?').join(',')}) ORDER BY position`,
  ).bind(...goalIds).all<MilestoneRow>();
  for (const m of results) out.set(m.goal_id, [...(out.get(m.goal_id) ?? []), m]);
  return out;
}

export async function listGoals(db: D1Database, userId: string, year: number | null, status: string | null) {
  const goals = (await db.prepare('SELECT * FROM goals WHERE user_id = ? ORDER BY target_year, created_at, rowid')
    .bind(userId).all<GoalRow>()).results
    .filter((g) => (year === null || g.target_year === year) && (status === null || g.status === status))
    .sort((a, b) => CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category)
      || (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0));
  const ids = goals.map((g) => g.id);
  const [ms, counts] = await Promise.all([milestonesOf(db, ids), countByGoal(db, userId, ids)]);
  return goals.map((g) => goalResponse(g, ms.get(g.id) ?? [], counts.get(g.id) ?? { open: 0, done: 0 }));
}

async function requireGoal(db: D1Database, userId: string, id: string): Promise<GoalRow> {
  const g = await db.prepare('SELECT * FROM goals WHERE id = ? AND user_id = ?').bind(id, userId).first<GoalRow>();
  if (!g) throw ApiError.notFound('GOAL_NOT_FOUND', 'Objetivo não encontrado.');
  return g;
}

async function getGoal(db: D1Database, userId: string, id: string) {
  const g = await requireGoal(db, userId, id);
  const [ms, counts] = await Promise.all([milestonesOf(db, [id]), countByGoal(db, userId, [id])]);
  return goalResponse(g, ms.get(id) ?? [], counts.get(id) ?? { open: 0, done: 0 });
}

interface GoalInput {
  title: string; description: string | null; motivation: string | null; category: string; targetYear: number;
  targetQuarter: number | null; deadline: string | null; metricUnit: string | null; metricStart: number | null;
  metricCurrent: number | null; metricTarget: number | null; status: string;
}

function readGoal(v: Validator): GoalInput {
  const title = v.text('title', { required: 'Informe o objetivo.', max: 160, maxMsg: 'Máximo de 160 caracteres.' });
  const description = v.text('description', { max: 5000, maxMsg: 'Máximo de 5000 caracteres.' });
  const motivation = v.text('motivation', { max: 2000, maxMsg: 'Máximo de 2000 caracteres.' });
  const category = v.oneOf('category', CATEGORIES, 'Escolha uma categoria.');
  const targetYear = v.int('targetYear', { required: 'Informe o ano.', min: 2020, max: 2100, msg: 'Ano inválido.' });
  const targetQuarter = v.int('targetQuarter', { min: 1, max: 4, msg: 'Trimestre de 1 a 4.' });
  const deadline = v.date('deadline');
  const metricUnit = v.text('metricUnit', { max: 40, maxMsg: 'Máximo de 40 caracteres.' });
  const metric = (f: string) => v.money(f, { digitsMsg: 'Número inválido.' });
  const metricStart = metric('metricStart');
  const metricCurrent = metric('metricCurrent');
  const metricTarget = metric('metricTarget');
  const status = v.oneOf('status', STATUSES) ?? 'ACTIVE';
  v.done();
  const r: GoalInput = { title: title!.trim(), description: clean(description), motivation: clean(motivation),
    category: category!, targetYear: targetYear!, targetQuarter, deadline, metricUnit: clean(metricUnit),
    metricStart, metricCurrent, metricTarget, status };
  const anyMetric = r.metricTarget !== null || r.metricCurrent !== null || r.metricStart !== null;
  if (anyMetric && r.metricTarget === null) {
    throw ApiError.badRequest('METRIC_TARGET_REQUIRED', 'Para medir o objetivo, informe o valor-alvo.');
  }
  if (r.deadline !== null && Number(r.deadline.slice(0, 4)) > r.targetYear) {
    throw ApiError.badRequest('DEADLINE_AFTER_YEAR', 'O prazo não pode ser depois do ano do objetivo.');
  }
  return r;
}

function readMilestone(v: Validator) {
  const title = v.text('title', { required: 'Descreva a etapa.', max: 200, maxMsg: 'Máximo de 200 caracteres.' });
  const dueDate = v.date('dueDate');
  const done = v.bool('done');
  v.done();
  return { title: title!.trim(), dueDate, done };
}

export function registerGoalRoutes(app: App) {
  app.use('/api/goals', requireAuth);
  app.use('/api/goals/*', requireAuth);
  const db = (c: AppContext) => c.env.DB;
  const uid = (c: AppContext) => c.get('userId');

  app.get('/api/goals', async (c) => {
    const y = c.req.query('year');
    const year = y === undefined || y === '' ? null : Number(y);
    if (year !== null && !Number.isInteger(year)) throw ApiError.badRequest('INVALID_PARAMETER', 'Parâmetro inválido: year.');
    const s = c.req.query('status') || null;
    if (s !== null && !(STATUSES as readonly string[]).includes(s)) {
      throw ApiError.badRequest('INVALID_PARAMETER', 'Parâmetro inválido: status.');
    }
    return json(await listGoals(db(c), uid(c), year, s));
  });

  app.get('/api/goals/:id', async (c) => json(await getGoal(db(c), uid(c), pathId(c))));

  app.post('/api/goals', async (c) => {
    const r = readGoal(Validator.of(await readJson(c)));
    const id = newId();
    const now = nowIso();
    await db(c).prepare(
      `INSERT INTO goals (id, user_id, title, description, motivation, category, target_year, target_quarter, deadline,
        metric_unit, metric_start, metric_current, metric_target, status, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    ).bind(id, uid(c), r.title, r.description, r.motivation, r.category, r.targetYear, r.targetQuarter, r.deadline,
      r.metricUnit, r.metricStart, r.metricCurrent, r.metricTarget, r.status, now, now).run();
    return json(await getGoal(db(c), uid(c), id), 201);
  });

  app.put('/api/goals/:id', async (c) => {
    const id = pathId(c);
    const r = readGoal(Validator.of(await readJson(c)));
    await requireGoal(db(c), uid(c), id);
    await db(c).prepare(
      `UPDATE goals SET title = ?, description = ?, motivation = ?, category = ?, target_year = ?, target_quarter = ?,
        deadline = ?, metric_unit = ?, metric_start = ?, metric_current = ?, metric_target = ?, status = ?,
        updated_at = ? WHERE id = ?`,
    ).bind(r.title, r.description, r.motivation, r.category, r.targetYear, r.targetQuarter, r.deadline, r.metricUnit,
      r.metricStart, r.metricCurrent, r.metricTarget, r.status, nowIso(), id).run();
    return json(await getGoal(db(c), uid(c), id));
  });

  app.delete('/api/goals/:id', async (c) => {
    const id = pathId(c);
    const goal = await requireGoal(db(c), uid(c), id);
    await db(c).prepare('DELETE FROM goals WHERE id = ?').bind(id).run();
    if (goal.image_id) await deleteImage(db(c), uid(c), goal.image_id);
    return noContent();
  });

  app.post('/api/goals/:id/milestones', async (c) => {
    const id = pathId(c);
    await requireGoal(db(c), uid(c), id);
    const r = readMilestone(Validator.of(await readJson(c)));
    const agg = await db(c).prepare('SELECT COUNT(*) AS n, COALESCE(MAX(position), 0) AS p FROM goal_milestones WHERE goal_id = ?')
      .bind(id).first<{ n: number; p: number }>();
    if ((agg?.n ?? 0) >= MAX_MILESTONES) {
      throw ApiError.badRequest('TOO_MANY_MILESTONES', 'Máximo de 50 etapas por objetivo.');
    }
    const now = nowIso();
    await db(c).prepare(
      'INSERT INTO goal_milestones (id, goal_id, title, due_date, done_at, position, created_at) VALUES (?,?,?,?,?,?,?)',
    ).bind(newId(), id, r.title, r.dueDate, r.done ? now : null, (agg?.p ?? 0) + 1, now).run();
    return json(await getGoal(db(c), uid(c), id), 201);
  });

  app.put('/api/goals/:id/milestones/:milestoneId', async (c) => {
    const id = pathId(c);
    const mid = pathId(c, 'milestoneId');
    await requireGoal(db(c), uid(c), id);
    const r = readMilestone(Validator.of(await readJson(c)));
    const m = await db(c).prepare('SELECT * FROM goal_milestones WHERE id = ? AND goal_id = ?').bind(mid, id)
      .first<MilestoneRow>();
    if (!m) throw ApiError.notFound('MILESTONE_NOT_FOUND', 'Etapa não encontrada.');
    // Concluir guarda a data uma vez; desmarcar apaga.
    const doneAt = r.done ? (m.done_at ?? nowIso()) : null;
    await db(c).prepare('UPDATE goal_milestones SET title = ?, due_date = ?, done_at = ? WHERE id = ?')
      .bind(r.title, r.dueDate, doneAt, mid).run();
    return json(await getGoal(db(c), uid(c), id));
  });

  app.delete('/api/goals/:id/milestones/:milestoneId', async (c) => {
    const id = pathId(c);
    const mid = pathId(c, 'milestoneId');
    await requireGoal(db(c), uid(c), id);
    await db(c).prepare('DELETE FROM goal_milestones WHERE id = ? AND goal_id = ?').bind(mid, id).run();
    return json(await getGoal(db(c), uid(c), id));
  });

  // Imagem do Vision Board: uma por objetivo; trocar apaga a anterior.
  app.put('/api/goals/:id/image', async (c) => {
    const id = pathId(c);
    const goal = await requireGoal(db(c), uid(c), id);
    const imageId = await storeImage(c, uid(c));
    await db(c).prepare('UPDATE goals SET image_id = ?, updated_at = ? WHERE id = ?').bind(imageId, nowIso(), id).run();
    if (goal.image_id) await deleteImage(db(c), uid(c), goal.image_id);
    return json(await getGoal(db(c), uid(c), id));
  });
  app.delete('/api/goals/:id/image', async (c) => {
    const id = pathId(c);
    const goal = await requireGoal(db(c), uid(c), id);
    if (goal.image_id) {
      await db(c).prepare('UPDATE goals SET image_id = NULL, updated_at = ? WHERE id = ?').bind(nowIso(), id).run();
      await deleteImage(db(c), uid(c), goal.image_id);
    }
    return json(await getGoal(db(c), uid(c), id));
  });
}
