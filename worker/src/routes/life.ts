import { Hono } from 'hono';
import type { AppContext, Env } from '../lib/http';
import { ApiError, json, newId, noContent, nowIso, pathId, readJson } from '../lib/http';
import { addDays } from '../lib/dates';
import { dateRange, fromHundredths, hundredths, mondayOf, opt, queryDate, userToday } from '../lib/life';
import { Validator } from '../lib/validation';
import { requireAuth } from './auth';

/** Diário, decisões e saúde (treino, sono e medidas corporais). */

type App = Hono<{ Bindings: Env; Variables: { userId: string } }>;

/** Registros só do que já aconteceu: sem data vale hoje; data futura é recusada. */
function pastOrToday(date: string | null, today: string, message: string): string {
  const d = date ?? today;
  if (d > today) throw ApiError.badRequest('FUTURE_DATE', message);
  return d;
}

const avg1 = (values: (number | null)[]) => {
  const xs = values.filter((x): x is number => x !== null);
  return xs.length === 0 ? null : Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10;
};

// ---------- Diário ----------

const ENTRY_KINDS = ['DAILY', 'REFLECTION', 'GRATITUDE', 'LEARNING', 'PROBLEM', 'IDEA'] as const;
interface EntryRow {
  id: string; day: string; kind: string; title: string | null; content: string; mood: number | null;
  energy: number | null;
}
const entryResponse = (e: EntryRow) => ({ id: e.id, date: e.day, kind: e.kind, title: e.title, content: e.content,
  mood: e.mood, energy: e.energy });

function readEntry(raw: unknown) {
  const v = Validator.of(raw);
  const date = v.date('date');
  const kind = v.oneOf('kind', ENTRY_KINDS, 'Escolha o tipo.');
  const title = v.text('title', { max: 160, maxMsg: 'Máximo de 160 caracteres.' });
  const content = v.text('content', { required: 'Escreva algo.', max: 20000, maxMsg: 'Máximo de 20000 caracteres.' });
  const mood = v.int('mood', { min: 1, max: 5, msg: 'Humor de 1 a 5.' });
  const energy = v.int('energy', { min: 1, max: 5, msg: 'Energia de 1 a 5.' });
  v.done();
  return { date, kind: kind!, title: opt(title), content: content!.trim(), mood, energy };
}

export async function journalEntries(db: D1Database, userId: string, from: string, to: string) {
  return (await db.prepare(
    'SELECT * FROM journal_entries WHERE user_id = ? AND day BETWEEN ? AND ? ORDER BY day DESC, created_at DESC, rowid DESC',
  ).bind(userId, from, to).all<EntryRow>()).results;
}

export async function journalInsights(db: D1Database, userId: string, today: string) {
  const list = await journalEntries(db, userId, addDays(today, -29), today);
  const days = [...new Set(list.map((e) => e.day))].sort().map((day) => {
    const ofDay = list.filter((e) => e.day === day);
    return { date: day, mood: avg1(ofDay.map((e) => e.mood)), energy: avg1(ofDay.map((e) => e.energy)) };
  }).filter((p) => p.mood !== null || p.energy !== null);
  return { entries30: list.length, avgMood30: avg1(list.map((e) => e.mood)), avgEnergy30: avg1(list.map((e) => e.energy)),
    days };
}

// ---------- Decisões ----------

const DECISION_STATUSES = ['OPEN', 'DECIDED', 'REVIEWED'] as const;
interface DecisionRow {
  id: string; title: string; context: string | null; problem: string | null; alternatives: string | null;
  decision: string | null; justification: string | null; status: string; decided_on: string | null;
  review_date: string | null; outcome: string | null; lessons: string | null; goal_id: string | null;
}
export const reviewDue = (d: DecisionRow, today: string) =>
  d.status === 'DECIDED' && d.review_date !== null && d.review_date <= today;
const decisionResponse = (d: DecisionRow, today: string) => ({
  id: d.id, title: d.title, context: d.context, problem: d.problem, alternatives: d.alternatives, decision: d.decision,
  justification: d.justification, status: d.status, decidedOn: d.decided_on, reviewDate: d.review_date,
  outcome: d.outcome, lessons: d.lessons, goalId: d.goal_id, reviewDue: reviewDue(d, today),
});

export async function listDecisions(db: D1Database, userId: string, today: string, status: string | null) {
  const rank = (d: ReturnType<typeof decisionResponse>) =>
    (d.reviewDue ? 0 : d.status === 'OPEN' ? 1 : d.status === 'DECIDED' ? 2 : 3);
  return (await db.prepare('SELECT * FROM decisions WHERE user_id = ? ORDER BY created_at DESC, rowid DESC')
    .bind(userId).all<DecisionRow>()).results
    .filter((d) => status === null || d.status === status)
    .map((d) => decisionResponse(d, today))
    .map((d, i) => ({ d, i }))
    .sort((a, b) => rank(a.d) - rank(b.d) || a.i - b.i)
    .map((x) => x.d);
}

async function readDecision(db: D1Database, userId: string, raw: unknown, today: string, current: DecisionRow | null) {
  const v = Validator.of(raw);
  const long = (f: string) => opt(v.text(f, { max: 10000, maxMsg: 'Máximo de 10000 caracteres.' }));
  const title = v.text('title', { required: 'Informe a decisão a tomar.', max: 160, maxMsg: 'Máximo de 160 caracteres.' });
  const context = long('context');
  const problem = long('problem');
  const alternatives = long('alternatives');
  const decision = long('decision');
  const justification = long('justification');
  const status = v.oneOf('status', DECISION_STATUSES, 'Escolha a situação.');
  const decidedOn = v.date('decidedOn');
  const reviewDate = v.date('reviewDate');
  const outcome = long('outcome');
  const lessons = long('lessons');
  const goalId = v.uuid('goalId');
  v.done();
  if (goalId !== null && !(await db.prepare('SELECT 1 FROM goals WHERE id = ? AND user_id = ?').bind(goalId, userId)
    .first())) {
    throw ApiError.badRequest('GOAL_NOT_FOUND', 'Objetivo vinculado não encontrado.');
  }
  let decided: string | null = null;
  if (status === 'OPEN') {
    if (outcome !== null) {
      throw ApiError.badRequest('OUTCOME_BEFORE_DECISION', 'Registre o resultado depois de tomar a decisão.');
    }
  } else {
    if (decision === null) throw ApiError.badRequest('DECISION_REQUIRED', 'Descreva o que foi decidido.');
    if (status === 'REVIEWED' && outcome === null) {
      throw ApiError.badRequest('OUTCOME_REQUIRED', 'Para revisar, registre o que aconteceu de fato.');
    }
    decided = decidedOn ?? current?.decided_on ?? today;
    if (decided > today) throw ApiError.badRequest('FUTURE_DATE', 'A data da decisão não pode ser futura.');
    if (reviewDate !== null && reviewDate < decided) {
      throw ApiError.badRequest('REVIEW_BEFORE_DECISION', 'A revisão deve ser depois da decisão.');
    }
  }
  return [title!.trim(), context, problem, alternatives, decision, justification, status!, decided, reviewDate,
    outcome, lessons, goalId] as const;
}

// ---------- Saúde ----------

const WORKOUT_KINDS = ['STRENGTH', 'CARDIO', 'MOBILITY', 'SPORT', 'WALK', 'OTHER'] as const;
const HEALTH_WEEKS = 8;
interface WorkoutRow { id: string; day: string; kind: string; minutes: number; intensity: number | null; notes: string | null }
interface SleepRow { id: string; day: string; hours: number; quality: number | null; notes: string | null }
const workoutResponse = (w: WorkoutRow) => ({ id: w.id, date: w.day, kind: w.kind, minutes: w.minutes,
  intensity: w.intensity, notes: w.notes });
const sleepResponse = (s: SleepRow) => ({ id: s.id, date: s.day, hours: s.hours / 100, quality: s.quality,
  notes: s.notes });

/** Média de horas com 1 casa (arredondamento para cima no meio, como o HALF_UP da versão Java). */
function avgSleep(list: SleepRow[]): number | null {
  if (list.length === 0) return null;
  const sum = list.reduce((a, s) => a + s.hours, 0); // centésimos
  return Math.round((sum * 10) / (list.length * 100) + 1e-9) / 10;
}

async function healthSettings(db: D1Database, userId: string) {
  const s = await db.prepare('SELECT * FROM health_settings WHERE user_id = ?').bind(userId)
    .first<{ weekly_workout_target: number | null; sleep_target_hours: number | null }>();
  return { weeklyWorkoutTarget: s?.weekly_workout_target ?? null, sleepTargetHours: fromHundredths(s?.sleep_target_hours ?? null) };
}

export const workoutsBetween = async (db: D1Database, userId: string, from: string, to: string) => (await db.prepare(
  'SELECT * FROM health_workouts WHERE user_id = ? AND day BETWEEN ? AND ? ORDER BY day DESC, created_at DESC, rowid DESC',
).bind(userId, from, to).all<WorkoutRow>()).results;
export const sleepBetween = async (db: D1Database, userId: string, from: string, to: string) => (await db.prepare(
  'SELECT * FROM health_sleep WHERE user_id = ? AND day BETWEEN ? AND ? ORDER BY day DESC',
).bind(userId, from, to).all<SleepRow>()).results;

export async function healthOverview(db: D1Database, userId: string, today: string) {
  const weekStart = mondayOf(today);
  const first = addDays(weekStart, -7 * (HEALTH_WEEKS - 1));
  const ws = await workoutsBetween(db, userId, first, today);
  const ss = await sleepBetween(db, userId, first, today);
  const weeks = [];
  for (let w = first; w <= weekStart; w = addDays(w, 7)) {
    const end = addDays(w, 6);
    const inWeek = ws.filter((x) => x.day >= w && x.day <= end);
    weeks.push({ weekStart: w, workouts: inWeek.length, minutes: inWeek.reduce((a, x) => a + x.minutes, 0),
      avgSleep: avgSleep(ss.filter((x) => x.day >= w && x.day <= end)) });
  }
  const last7 = ss.filter((x) => x.day >= addDays(today, -6));
  const current = weeks[weeks.length - 1];
  return { settings: await healthSettings(db, userId), weekStart, workoutsThisWeek: current.workouts,
    minutesThisWeek: current.minutes, avgSleep7: avgSleep(last7), nightsLogged7: last7.length, weeks,
    recentWorkouts: ws.slice(0, 5).map(workoutResponse), recentSleep: ss.slice(0, 7).map(sleepResponse) };
}

// ---------- Acompanhamento físico (medidas corporais) ----------

/** Campo, limites em centésimos e mensagem de erro. Pelo menos uma medida por registro. */
const BODY_FIELDS = [
  ['weight', 'weight', 2000, 40000, 'Peso entre 20 e 400 kg.'],
  ['bodyFat', 'body_fat', 100, 7000, 'Gordura corporal entre 1% e 70%.'],
  ['waist', 'waist', 3000, 25000, 'Cintura entre 30 e 250 cm.'],
  ['hip', 'hip', 3000, 25000, 'Quadril entre 30 e 250 cm.'],
  ['chest', 'chest', 3000, 25000, 'Peito entre 30 e 250 cm.'],
  ['arm', 'arm', 1000, 10000, 'Braço entre 10 e 100 cm.'],
  ['thigh', 'thigh', 2000, 15000, 'Coxa entre 20 e 150 cm.'],
] as const;
type BodyKey = (typeof BODY_FIELDS)[number][0];
type BodyColumn = (typeof BODY_FIELDS)[number][1];
type BodyRow = { id: string; day: string; notes: string | null } & Record<BodyColumn, number | null>;

const bodyResponse = (b: BodyRow) => {
  const out: Record<string, unknown> = { id: b.id, date: b.day };
  for (const [key, col] of BODY_FIELDS) out[key] = fromHundredths(b[col]);
  out.notes = b.notes;
  return out as { id: string; date: string; notes: string | null } & Record<BodyKey, number | null>;
};

export const bodyBetween = async (db: D1Database, userId: string, from: string, to: string) => (await db.prepare(
  'SELECT * FROM body_measurements WHERE user_id = ? AND day BETWEEN ? AND ? ORDER BY day DESC',
).bind(userId, from, to).all<BodyRow>()).results.map(bodyResponse);

function readBody(raw: unknown) {
  const v = Validator.of(raw);
  const date = v.date('date');
  const values = BODY_FIELDS.map(([key, , min, max, msg]) => hundredths(v, key, { msg, min, max, digitsMsg: msg }));
  const notes = v.text('notes', { max: 1000, maxMsg: 'Máximo de 1000 caracteres.' });
  v.done();
  if (values.every((x) => x === null)) {
    throw ApiError.badRequest('BODY_EMPTY', 'Informe pelo menos uma medida.');
  }
  return { date, values, notes: opt(notes) };
}

function readWorkout(raw: unknown) {
  const v = Validator.of(raw);
  const date = v.date('date');
  const kind = v.oneOf('kind', WORKOUT_KINDS, 'Escolha o tipo.');
  const minutes = v.int('minutes', { required: 'Informe os minutos.', min: 1, max: 600, msg: 'De 1 a 600 minutos.' });
  const intensity = v.int('intensity', { min: 1, max: 3, msg: 'Intensidade de 1 a 3.' });
  const notes = v.text('notes', { max: 1000, maxMsg: 'Máximo de 1000 caracteres.' });
  v.done();
  return { date, kind: kind!, minutes: minutes!, intensity, notes: opt(notes) };
}

// ---------- Rotas ----------

export function registerLifeRoutes(app: App) {
  for (const p of ['/api/journal/*', '/api/decisions', '/api/decisions/*', '/api/health/*']) app.use(p, requireAuth);
  const db = (c: AppContext) => c.env.DB;
  const uid = (c: AppContext) => c.get('userId');
  const today = (c: AppContext) => userToday(db(c), uid(c));

  // Diário
  app.get('/api/journal/entries', async (c) => {
    const t = await today(c);
    const range = dateRange(queryDate(c, 'from') ?? addDays(t, -89), queryDate(c, 'to') ?? t, 3660);
    const kind = c.req.query('kind') || null;
    if (kind !== null && !(ENTRY_KINDS as readonly string[]).includes(kind)) {
      throw ApiError.badRequest('INVALID_PARAMETER', 'Parâmetro inválido: kind.');
    }
    const q = c.req.query('q')?.trim().toLowerCase() || null;
    return json((await journalEntries(db(c), uid(c), range.from, range.to))
      .filter((e) => kind === null || e.kind === kind)
      .filter((e) => q === null || e.content.toLowerCase().includes(q) || (e.title ?? '').toLowerCase().includes(q))
      .map(entryResponse));
  });
  app.get('/api/journal/insights', async (c) => json(await journalInsights(db(c), uid(c), await today(c))));
  app.post('/api/journal/entries', async (c) => {
    const e = readEntry(await readJson(c));
    const day = pastOrToday(e.date, await today(c), 'O diário registra o que já aconteceu.');
    const id = newId();
    const now = nowIso();
    await db(c).prepare(
      `INSERT INTO journal_entries (id, user_id, day, kind, title, content, mood, energy, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
    ).bind(id, uid(c), day, e.kind, e.title, e.content, e.mood, e.energy, now, now).run();
    return json(entryResponse((await db(c).prepare('SELECT * FROM journal_entries WHERE id = ?').bind(id).first<EntryRow>())!), 201);
  });
  app.put('/api/journal/entries/:id', async (c) => {
    const id = pathId(c);
    const e = readEntry(await readJson(c));
    if (!(await db(c).prepare('SELECT 1 FROM journal_entries WHERE id = ? AND user_id = ?').bind(id, uid(c)).first())) {
      throw ApiError.notFound('ENTRY_NOT_FOUND', 'Registro não encontrado.');
    }
    const day = pastOrToday(e.date, await today(c), 'O diário registra o que já aconteceu.');
    await db(c).prepare(
      'UPDATE journal_entries SET day = ?, kind = ?, title = ?, content = ?, mood = ?, energy = ?, updated_at = ? WHERE id = ?',
    ).bind(day, e.kind, e.title, e.content, e.mood, e.energy, nowIso(), id).run();
    return json(entryResponse((await db(c).prepare('SELECT * FROM journal_entries WHERE id = ?').bind(id).first<EntryRow>())!));
  });
  app.delete('/api/journal/entries/:id', async (c) => {
    const r = await db(c).prepare('DELETE FROM journal_entries WHERE id = ? AND user_id = ?').bind(pathId(c), uid(c)).run();
    if (r.meta.changes !== 1) throw ApiError.notFound('ENTRY_NOT_FOUND', 'Registro não encontrado.');
    return noContent();
  });

  // Decisões
  app.get('/api/decisions', async (c) => {
    const s = c.req.query('status') || null;
    if (s !== null && !(DECISION_STATUSES as readonly string[]).includes(s)) {
      throw ApiError.badRequest('INVALID_PARAMETER', 'Parâmetro inválido: status.');
    }
    return json(await listDecisions(db(c), uid(c), await today(c), s));
  });
  const getDecision = async (c: AppContext, id: string) => {
    const d = await db(c).prepare('SELECT * FROM decisions WHERE id = ? AND user_id = ?').bind(id, uid(c))
      .first<DecisionRow>();
    if (!d) throw ApiError.notFound('DECISION_NOT_FOUND', 'Decisão não encontrada.');
    return d;
  };
  const COLS = 'title, context, problem, alternatives, decision, justification, status, decided_on, review_date, outcome, lessons, goal_id';
  app.post('/api/decisions', async (c) => {
    const t = await today(c);
    const vals = await readDecision(db(c), uid(c), await readJson(c), t, null);
    const id = newId();
    const now = nowIso();
    await db(c).prepare(`INSERT INTO decisions (id, user_id, ${COLS}, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .bind(id, uid(c), ...vals, now, now).run();
    return json(decisionResponse(await getDecision(c, id), t), 201);
  });
  app.put('/api/decisions/:id', async (c) => {
    const t = await today(c);
    const id = pathId(c);
    const body = await readJson(c);
    const current = await getDecision(c, id);
    const vals = await readDecision(db(c), uid(c), body, t, current);
    await db(c).prepare(
      `UPDATE decisions SET ${COLS.split(', ').map((col) => `${col} = ?`).join(', ')}, updated_at = ? WHERE id = ?`,
    ).bind(...vals, nowIso(), id).run();
    return json(decisionResponse(await getDecision(c, id), t));
  });
  app.delete('/api/decisions/:id', async (c) => {
    const d = await getDecision(c, pathId(c));
    await db(c).prepare('DELETE FROM decisions WHERE id = ?').bind(d.id).run();
    return noContent();
  });

  // Saúde (rotas abaixo de /api/health; /api/health sozinho é o teste de vida, sem login)
  app.get('/api/health/overview', async (c) => json(await healthOverview(db(c), uid(c), await today(c))));
  app.put('/api/health/settings', async (c) => {
    const v = Validator.of(await readJson(c));
    const target = v.int('weeklyWorkoutTarget', { min: 1, max: 14, msg: 'De 1 a 14 treinos por semana.' });
    const sleep = hundredths(v, 'sleepTargetHours', { msg: 'Entre 3 e 14 horas.', min: 300, max: 1400 });
    v.done();
    await db(c).prepare(
      `INSERT INTO health_settings (user_id, weekly_workout_target, sleep_target_hours, updated_at) VALUES (?,?,?,?)
       ON CONFLICT (user_id) DO UPDATE SET weekly_workout_target = excluded.weekly_workout_target,
         sleep_target_hours = excluded.sleep_target_hours, updated_at = excluded.updated_at`,
    ).bind(uid(c), target, sleep, nowIso()).run();
    return json(await healthSettings(db(c), uid(c)));
  });
  app.get('/api/health/workouts', async (c) => {
    const t = await today(c);
    const r = dateRange(queryDate(c, 'from') ?? addDays(t, -29), queryDate(c, 'to') ?? t, 366);
    return json((await workoutsBetween(db(c), uid(c), r.from, r.to)).map(workoutResponse));
  });
  const getWorkout = async (c: AppContext, id: string) => {
    const w = await db(c).prepare('SELECT * FROM health_workouts WHERE id = ? AND user_id = ?').bind(id, uid(c))
      .first<WorkoutRow>();
    if (!w) throw ApiError.notFound('WORKOUT_NOT_FOUND', 'Treino não encontrado.');
    return w;
  };
  app.post('/api/health/workouts', async (c) => {
    const w = readWorkout(await readJson(c));
    const day = pastOrToday(w.date, await today(c), 'Registre só o que já aconteceu.');
    const id = newId();
    const now = nowIso();
    await db(c).prepare(
      `INSERT INTO health_workouts (id, user_id, day, kind, minutes, intensity, notes, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?)`,
    ).bind(id, uid(c), day, w.kind, w.minutes, w.intensity, w.notes, now, now).run();
    return json(workoutResponse(await getWorkout(c, id)), 201);
  });
  app.put('/api/health/workouts/:id', async (c) => {
    const id = pathId(c);
    const w = readWorkout(await readJson(c));
    await getWorkout(c, id);
    const day = pastOrToday(w.date, await today(c), 'Registre só o que já aconteceu.');
    await db(c).prepare(
      'UPDATE health_workouts SET day = ?, kind = ?, minutes = ?, intensity = ?, notes = ?, updated_at = ? WHERE id = ?',
    ).bind(day, w.kind, w.minutes, w.intensity, w.notes, nowIso(), id).run();
    return json(workoutResponse(await getWorkout(c, id)));
  });
  app.delete('/api/health/workouts/:id', async (c) => {
    const w = await getWorkout(c, pathId(c));
    await db(c).prepare('DELETE FROM health_workouts WHERE id = ?').bind(w.id).run();
    return noContent();
  });
  app.get('/api/health/sleep', async (c) => {
    const t = await today(c);
    const r = dateRange(queryDate(c, 'from') ?? addDays(t, -29), queryDate(c, 'to') ?? t, 366);
    return json((await sleepBetween(db(c), uid(c), r.from, r.to)).map(sleepResponse));
  });
  /** Uma noite por data: registrar de novo a mesma data substitui o valor. */
  app.put('/api/health/sleep', async (c) => {
    const v = Validator.of(await readJson(c));
    const date = v.date('date', 'Informe a data.');
    const hours = hundredths(v, 'hours', { required: 'Informe as horas.', msg: 'Entre 0,25 e 24 horas.', min: 25, max: 2400 });
    const quality = v.int('quality', { min: 1, max: 5, msg: 'Qualidade de 1 a 5.' });
    const notes = v.text('notes', { max: 1000, maxMsg: 'Máximo de 1000 caracteres.' });
    v.done();
    const day = pastOrToday(date, await today(c), 'Registre só o que já aconteceu.');
    const now = nowIso();
    await db(c).prepare(
      `INSERT INTO health_sleep (id, user_id, day, hours, quality, notes, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)
       ON CONFLICT (user_id, day) DO UPDATE SET hours = excluded.hours, quality = excluded.quality,
         notes = excluded.notes, updated_at = excluded.updated_at`,
    ).bind(newId(), uid(c), day, hours, quality, opt(notes), now, now).run();
    return json(sleepResponse((await db(c).prepare('SELECT * FROM health_sleep WHERE user_id = ? AND day = ?')
      .bind(uid(c), day).first<SleepRow>())!));
  });
  app.get('/api/health/body', async (c) => {
    const t = await today(c);
    const r = dateRange(queryDate(c, 'from') ?? addDays(t, -364), queryDate(c, 'to') ?? t, 3660);
    return json(await bodyBetween(db(c), uid(c), r.from, r.to));
  });
  /** Um registro por data: medir de novo na mesma data substitui os valores. */
  app.put('/api/health/body', async (c) => {
    const b = readBody(await readJson(c));
    const day = pastOrToday(b.date, await today(c), 'Registre só medidas já feitas.');
    const now = nowIso();
    const cols = BODY_FIELDS.map((f) => f[1]);
    await db(c).prepare(
      `INSERT INTO body_measurements (id, user_id, day, ${cols.join(', ')}, notes, created_at, updated_at)
       VALUES (?,?,?,${cols.map(() => '?').join(',')},?,?,?)
       ON CONFLICT (user_id, day) DO UPDATE SET ${cols.map((x) => `${x} = excluded.${x}`).join(', ')},
         notes = excluded.notes, updated_at = excluded.updated_at`,
    ).bind(newId(), uid(c), day, ...b.values, b.notes, now, now).run();
    return json(bodyResponse((await db(c).prepare('SELECT * FROM body_measurements WHERE user_id = ? AND day = ?')
      .bind(uid(c), day).first<BodyRow>())!));
  });
  app.delete('/api/health/body/:id', async (c) => {
    const r = await db(c).prepare('DELETE FROM body_measurements WHERE id = ? AND user_id = ?').bind(pathId(c), uid(c)).run();
    if (r.meta.changes !== 1) throw ApiError.notFound('BODY_NOT_FOUND', 'Medida não encontrada.');
    return noContent();
  });

  app.delete('/api/health/sleep/:id', async (c) => {
    const r = await db(c).prepare('DELETE FROM health_sleep WHERE id = ? AND user_id = ?').bind(pathId(c), uid(c)).run();
    if (r.meta.changes !== 1) throw ApiError.notFound('SLEEP_NOT_FOUND', 'Registro de sono não encontrado.');
    return noContent();
  });
}

export async function exportLife(db: D1Database, userId: string, today: string) {
  const all = async <T>(sql: string) => (await db.prepare(sql).bind(userId).all<T>()).results;
  return {
    journal: (await all<EntryRow>('SELECT * FROM journal_entries WHERE user_id = ? ORDER BY day DESC, created_at DESC'))
      .map(entryResponse),
    decisions: (await all<DecisionRow>('SELECT * FROM decisions WHERE user_id = ? ORDER BY created_at DESC'))
      .map((d) => decisionResponse(d, today)),
    health: {
      settings: await healthSettings(db, userId),
      workouts: (await all<WorkoutRow>('SELECT * FROM health_workouts WHERE user_id = ? ORDER BY day DESC')).map(workoutResponse),
      sleep: (await all<SleepRow>('SELECT * FROM health_sleep WHERE user_id = ? ORDER BY day DESC')).map(sleepResponse),
      body: (await all<BodyRow>('SELECT * FROM body_measurements WHERE user_id = ? ORDER BY day DESC')).map(bodyResponse),
    },
  };
}
