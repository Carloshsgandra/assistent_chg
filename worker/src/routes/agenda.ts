import { Hono } from 'hono';
import type { AppContext, Env } from '../lib/http';
import { ApiError, json, newId, noContent, nowIso, pathId, readJson } from '../lib/http';
import { addDays } from '../lib/dates';
import {
  dateRange, eachDay, fromMask, localDate, maskHas, minutesOf, opt, pathDate, queryDate, readTime, readWeekdays,
  toMask, userToday, userZone,
} from '../lib/life';
import { Validator } from '../lib/validation';
import { requireAuth } from './auth';
import { LIFE_AREAS } from './tasks';

/** Agenda (compromissos, com repetição semanal) e hábitos, portados da versão Java. */

type App = Hono<{ Bindings: Env; Variables: { userId: string } }>;

export const MAX_EVENT_RANGE_DAYS = 62;
const KINDS = ['FIXED', 'FLEXIBLE', 'TIME_BLOCK'] as const;
/** Paleta de cores dos compromissos (o frontend define o tom de cada chave nos temas claro e escuro). */
export const EVENT_COLORS = ['RED', 'ORANGE', 'YELLOW', 'GREEN', 'TEAL', 'BLUE', 'INDIGO', 'PURPLE', 'PINK', 'GRAY'] as const;
const MAX_TRAVEL_MINUTES = 600;

// ---------- Compromissos ----------

interface EventRow {
  id: string; user_id: string; title: string; notes: string | null; location: string | null; category: string;
  kind: string; start_date: string; start_time: string | null; end_time: string | null; repeat_days: number;
  repeat_until: string | null; task_id: string | null; color: string | null; travel_before: number;
  travel_after: number;
}
type Ev = EventRow & { skipped: Set<string> };

export interface Occurrence {
  eventId: string; date: string; title: string; location: string | null; category: string; kind: string;
  startTime: string | null; endTime: string | null; allDay: boolean; recurring: boolean; taskId: string | null;
  color: string | null; travelBefore: number; travelAfter: number;
}

function occursOn(e: Ev, day: string): boolean {
  if (day < e.start_date || e.skipped.has(day)) return false;
  if (e.repeat_days === 0) return day === e.start_date;
  if (e.repeat_until !== null && day > e.repeat_until) return false;
  return maskHas(e.repeat_days, day);
}

const eventResponse = (e: Ev) => ({
  id: e.id, title: e.title, notes: e.notes, location: e.location, category: e.category, kind: e.kind,
  date: e.start_date, startTime: e.start_time, endTime: e.end_time, repeatDays: fromMask(e.repeat_days),
  repeatUntil: e.repeat_until, taskId: e.task_id, color: e.color, travelBefore: e.travel_before,
  travelAfter: e.travel_after, skippedDates: [...e.skipped].sort(),
});

const occurrence = (e: Ev, day: string): Occurrence => ({
  eventId: e.id, date: day, title: e.title, location: e.location, category: e.category, kind: e.kind,
  startTime: e.start_time, endTime: e.end_time, allDay: e.start_time === null, recurring: e.repeat_days !== 0,
  taskId: e.task_id, color: e.color, travelBefore: e.travel_before, travelAfter: e.travel_after,
});

/** Deslocamento de ida e volta do compromisso, em minutos. */
export const travelMinutes = (o: Occurrence) => o.travelBefore + o.travelAfter;

export const durationMinutes = (o: Occurrence) =>
  (o.allDay || !o.startTime || !o.endTime ? 0 : minutesOf(o.endTime) - minutesOf(o.startTime));

async function withSkips(db: D1Database, rows: EventRow[]): Promise<Ev[]> {
  if (rows.length === 0) return [];
  const skips = (await db.prepare(
    `SELECT event_id, day FROM event_exceptions WHERE event_id IN (${rows.map(() => '?').join(',')})`,
  ).bind(...rows.map((r) => r.id)).all<{ event_id: string; day: string }>()).results;
  return rows.map((r) => ({ ...r, skipped: new Set(skips.filter((s) => s.event_id === r.id).map((s) => s.day)) }));
}

/** Ocorrências concretas no intervalo, em ordem do dia (dia inteiro primeiro, depois por horário e título). */
export async function occurrences(db: D1Database, userId: string, from: string, to: string): Promise<Occurrence[]> {
  const range = dateRange(from, to, MAX_EVENT_RANGE_DAYS);
  const rows = (await db.prepare(
    `SELECT * FROM events WHERE user_id = ? AND start_date <= ?
       AND (start_date >= ? OR (repeat_days <> 0 AND (repeat_until IS NULL OR repeat_until >= ?)))`,
  ).bind(userId, range.to, range.from, range.from).all<EventRow>()).results;
  const result: Occurrence[] = [];
  for (const e of await withSkips(db, rows)) {
    for (const d of eachDay(range.from, range.to)) if (occursOn(e, d)) result.push(occurrence(e, d));
  }
  return result.sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1)
    : a.allDay !== b.allDay ? (a.allDay ? -1 : 1)
      : (a.startTime ?? '') !== (b.startTime ?? '') ? ((a.startTime ?? '') < (b.startTime ?? '') ? -1 : 1)
        : a.title.localeCompare(b.title)));
}

async function requireEvent(db: D1Database, userId: string, id: string): Promise<Ev> {
  const r = await db.prepare('SELECT * FROM events WHERE id = ? AND user_id = ?').bind(id, userId).first<EventRow>();
  if (!r) throw ApiError.notFound('EVENT_NOT_FOUND', 'Compromisso não encontrado.');
  return (await withSkips(db, [r]))[0];
}

async function readEvent(db: D1Database, userId: string, raw: unknown) {
  const v = Validator.of(raw);
  const title = v.text('title', { required: 'Informe o título.', max: 160, maxMsg: 'Máximo de 160 caracteres.' });
  const notes = v.text('notes', { max: 5000, maxMsg: 'Máximo de 5000 caracteres.' });
  const location = v.text('location', { max: 200, maxMsg: 'Máximo de 200 caracteres.' });
  const category = v.oneOf('category', LIFE_AREAS, 'Escolha a área.');
  const kind = v.oneOf('kind', KINDS, 'Escolha o tipo.');
  const date = v.date('date', 'Informe a data.');
  const startTime = readTime(v, 'startTime');
  const endTime = readTime(v, 'endTime');
  const repeatDays = readWeekdays(v, 'repeatDays') ?? [];
  const repeatUntil = v.date('repeatUntil');
  const taskId = v.uuid('taskId');
  const color = v.oneOf('color', EVENT_COLORS);
  const travelBefore = v.int('travelBefore', { min: 0, max: MAX_TRAVEL_MINUTES,
    msg: `Deslocamento de 0 a ${MAX_TRAVEL_MINUTES} minutos.` }) ?? 0;
  const travelAfter = v.int('travelAfter', { min: 0, max: MAX_TRAVEL_MINUTES,
    msg: `Deslocamento de 0 a ${MAX_TRAVEL_MINUTES} minutos.` }) ?? 0;
  v.done();
  if ((startTime === null) !== (endTime === null)) {
    throw ApiError.badRequest('INVALID_TIME', 'Informe início e fim, ou nenhum (dia inteiro).');
  }
  if (startTime !== null && endTime! <= startTime) {
    throw ApiError.badRequest('INVALID_TIME', 'O fim deve ser depois do início.');
  }
  const recurring = repeatDays.length > 0;
  if (recurring && repeatUntil !== null && repeatUntil < date!) {
    throw ApiError.badRequest('INVALID_REPEAT_UNTIL', 'O fim da repetição deve ser depois do início.');
  }
  if (kind === 'TIME_BLOCK' && startTime === null) {
    throw ApiError.badRequest('TIME_BLOCK_NEEDS_TIME', 'Bloco de tempo precisa de horário de início e fim.');
  }
  if (taskId !== null && !(await db.prepare('SELECT 1 FROM tasks WHERE id = ? AND user_id = ?').bind(taskId, userId)
    .first())) {
    throw ApiError.notFound('TASK_NOT_FOUND', 'Tarefa não encontrada.');
  }
  const mask = toMask(repeatDays);
  return { title: title!.trim(), notes: opt(notes), location: opt(location), category: category!, kind: kind!,
    date: date!, startTime, endTime, mask, repeatUntil: mask === 0 ? null : repeatUntil, taskId, color, travelBefore,
    travelAfter };
}

// ---------- Hábitos ----------

const HABIT_WINDOW_DAYS = 28;

interface HabitRow {
  id: string; name: string; description: string | null; days_mask: number; archived: number; created_at: string;
}

/** Consistência sem punição: o que foi feito nos dias programados das últimas 4 semanas. */
export function habitStats(h: HabitRow, checks: Set<string>, today: string, tz: string) {
  const created = localDate(h.created_at, tz);
  let start = addDays(today, -(HABIT_WINDOW_DAYS - 1));
  if (created > start) start = created;
  let scheduled = 0;
  let done = 0;
  for (const d of eachDay(start, today)) {
    if (!maskHas(h.days_mask, d)) continue;
    const checked = checks.has(d);
    if (d === today && !checked) continue; // hoje ainda não acabou
    scheduled++;
    if (checked) done++;
  }
  let streak = 0;
  let d = today;
  if (maskHas(h.days_mask, d) && !checks.has(d)) d = addDays(d, -1);
  for (let i = 0; i < 366 && d >= created; i++, d = addDays(d, -1)) {
    if (!maskHas(h.days_mask, d)) continue;
    if (!checks.has(d)) break;
    streak++;
  }
  return { scheduled, done, consistency: scheduled === 0 ? null : Math.round((done * 100) / scheduled), streak };
}

export async function listHabits(db: D1Database, userId: string, from: string | null, to: string | null,
  includeArchived: boolean) {
  const tz = await userZone(db, userId);
  const today = localDate(new Date().toISOString(), tz);
  const range = dateRange(from ?? addDays(today, -6), to ?? today, 62);
  const list = (await db.prepare('SELECT * FROM habits WHERE user_id = ? ORDER BY created_at, rowid').bind(userId)
    .all<HabitRow>()).results.filter((h) => includeArchived || !h.archived);
  if (list.length === 0) return [];
  const statsFrom = addDays(today, -(HABIT_WINDOW_DAYS + 366));
  const loadFrom = range.from < statsFrom ? range.from : statsFrom;
  const loadTo = range.to > today ? range.to : today;
  const checks = (await db.prepare(
    `SELECT habit_id, day FROM habit_checks WHERE habit_id IN (${list.map(() => '?').join(',')}) AND day BETWEEN ? AND ?`,
  ).bind(...list.map((h) => h.id), loadFrom, loadTo).all<{ habit_id: string; day: string }>()).results;
  return list.map((h) => {
    const all = new Set(checks.filter((c) => c.habit_id === h.id).map((c) => c.day));
    return {
      id: h.id, name: h.name, description: h.description, days: fromMask(h.days_mask), archived: !!h.archived,
      checks: [...all].filter((d) => d >= range.from && d <= range.to).sort(),
      scheduledToday: maskHas(h.days_mask, today), doneToday: all.has(today), stats: habitStats(h, all, today, tz),
    };
  });
}

async function findHabit(db: D1Database, userId: string, id: string) {
  const h = (await listHabits(db, userId, null, null, true)).find((x) => x.id === id);
  if (!h) throw ApiError.notFound('HABIT_NOT_FOUND', 'Hábito não encontrado.');
  return h;
}

async function requireHabit(db: D1Database, userId: string, id: string) {
  if (!(await db.prepare('SELECT 1 FROM habits WHERE id = ? AND user_id = ?').bind(id, userId).first())) {
    throw ApiError.notFound('HABIT_NOT_FOUND', 'Hábito não encontrado.');
  }
}

function readHabit(raw: unknown) {
  const v = Validator.of(raw);
  const name = v.text('name', { required: 'Dê um nome ao hábito.', max: 120, maxMsg: 'Máximo de 120 caracteres.' });
  const description = v.text('description', { max: 2000, maxMsg: 'Máximo de 2000 caracteres.' });
  const days = readWeekdays(v, 'days', 'Escolha ao menos um dia da semana.');
  const archived = v.bool('archived');
  v.done();
  return { name: name!.trim(), description: opt(description), mask: toMask(days!), archived: archived ? 1 : 0 };
}

// ---------- Rotas ----------

export function registerAgendaRoutes(app: App) {
  for (const p of ['/api/events', '/api/events/*', '/api/habits', '/api/habits/*']) app.use(p, requireAuth);
  const db = (c: AppContext) => c.env.DB;
  const uid = (c: AppContext) => c.get('userId');

  app.get('/api/events', async (c) =>
    json(await occurrences(db(c), uid(c), queryDate(c, 'from') as string, queryDate(c, 'to') as string)));
  app.get('/api/events/:id', async (c) => json(eventResponse(await requireEvent(db(c), uid(c), pathId(c)))));

  app.post('/api/events', async (c) => {
    const e = await readEvent(db(c), uid(c), await readJson(c));
    const id = newId();
    const now = nowIso();
    await db(c).prepare(
      `INSERT INTO events (id, user_id, title, notes, location, category, kind, start_date, start_time, end_time,
         repeat_days, repeat_until, task_id, color, travel_before, travel_after, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    ).bind(id, uid(c), e.title, e.notes, e.location, e.category, e.kind, e.date, e.startTime, e.endTime, e.mask,
      e.repeatUntil, e.taskId, e.color, e.travelBefore, e.travelAfter, now, now).run();
    return json(eventResponse(await requireEvent(db(c), uid(c), id)), 201);
  });

  app.put('/api/events/:id', async (c) => {
    const id = pathId(c);
    const e = await readEvent(db(c), uid(c), await readJson(c));
    await requireEvent(db(c), uid(c), id);
    await db(c).prepare(
      `UPDATE events SET title = ?, notes = ?, location = ?, category = ?, kind = ?, start_date = ?, start_time = ?,
         end_time = ?, repeat_days = ?, repeat_until = ?, task_id = ?, color = ?, travel_before = ?, travel_after = ?,
         updated_at = ? WHERE id = ? AND user_id = ?`,
    ).bind(e.title, e.notes, e.location, e.category, e.kind, e.date, e.startTime, e.endTime, e.mask, e.repeatUntil,
      e.taskId, e.color, e.travelBefore, e.travelAfter, nowIso(), id, uid(c)).run();
    return json(eventResponse(await requireEvent(db(c), uid(c), id)));
  });

  app.delete('/api/events/:id', async (c) => {
    const e = await requireEvent(db(c), uid(c), pathId(c));
    await db(c).prepare('DELETE FROM events WHERE id = ?').bind(e.id).run();
    return noContent();
  });

  /** Cancela uma única ocorrência de um compromisso que se repete. */
  app.delete('/api/events/:id/occurrences/:date', async (c) => {
    const e = await requireEvent(db(c), uid(c), pathId(c));
    const day = pathDate(c);
    if (e.repeat_days === 0) throw ApiError.badRequest('NOT_RECURRING', 'Este evento não se repete; exclua-o diretamente.');
    if (!occursOn(e, day)) throw ApiError.badRequest('NO_OCCURRENCE', 'Não há ocorrência deste evento nesta data.');
    await db(c).prepare('INSERT OR IGNORE INTO event_exceptions (event_id, day) VALUES (?, ?)').bind(e.id, day).run();
    return json(eventResponse(await requireEvent(db(c), uid(c), e.id)));
  });

  app.get('/api/habits', async (c) => {
    const inc = c.req.query('includeArchived');
    if (inc !== undefined && inc !== 'true' && inc !== 'false') {
      throw ApiError.badRequest('INVALID_PARAMETER', 'Parâmetro inválido: includeArchived.');
    }
    return json(await listHabits(db(c), uid(c), queryDate(c, 'from'), queryDate(c, 'to'), inc === 'true'));
  });

  app.post('/api/habits', async (c) => {
    const h = readHabit(await readJson(c));
    const id = newId();
    const now = nowIso();
    await db(c).prepare(
      'INSERT INTO habits (id, user_id, name, description, days_mask, archived, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)',
    ).bind(id, uid(c), h.name, h.description, h.mask, h.archived, now, now).run();
    return json(await findHabit(db(c), uid(c), id), 201);
  });

  app.put('/api/habits/:id', async (c) => {
    const id = pathId(c);
    const h = readHabit(await readJson(c));
    await requireHabit(db(c), uid(c), id);
    await db(c).prepare(
      'UPDATE habits SET name = ?, description = ?, days_mask = ?, archived = ?, updated_at = ? WHERE id = ? AND user_id = ?',
    ).bind(h.name, h.description, h.mask, h.archived, nowIso(), id, uid(c)).run();
    return json(await findHabit(db(c), uid(c), id));
  });

  app.delete('/api/habits/:id', async (c) => {
    const id = pathId(c);
    await requireHabit(db(c), uid(c), id);
    await db(c).prepare('DELETE FROM habits WHERE id = ?').bind(id).run();
    return noContent();
  });

  app.put('/api/habits/:id/checks/:date', async (c) => {
    const id = pathId(c);
    const day = pathDate(c);
    await requireHabit(db(c), uid(c), id);
    if (day > await userToday(db(c), uid(c))) {
      throw ApiError.badRequest('FUTURE_DATE', 'Não é possível marcar um dia que ainda não aconteceu.');
    }
    await db(c).prepare('INSERT OR IGNORE INTO habit_checks (habit_id, day, created_at) VALUES (?, ?, ?)')
      .bind(id, day, nowIso()).run();
    return json(await findHabit(db(c), uid(c), id));
  });

  app.delete('/api/habits/:id/checks/:date', async (c) => {
    const id = pathId(c);
    const day = pathDate(c);
    await requireHabit(db(c), uid(c), id);
    await db(c).prepare('DELETE FROM habit_checks WHERE habit_id = ? AND day = ?').bind(id, day).run();
    return json(await findHabit(db(c), uid(c), id));
  });
}

export async function exportEvents(db: D1Database, userId: string) {
  const rows = (await db.prepare('SELECT * FROM events WHERE user_id = ? ORDER BY start_date, rowid').bind(userId)
    .all<EventRow>()).results;
  return (await withSkips(db, rows)).map(eventResponse);
}

export async function exportHabits(db: D1Database, userId: string) {
  const habits = (await db.prepare('SELECT * FROM habits WHERE user_id = ? ORDER BY created_at').bind(userId)
    .all<HabitRow>()).results;
  const checks = (await db.prepare(
    'SELECT c.habit_id, c.day FROM habit_checks c JOIN habits h ON h.id = c.habit_id WHERE h.user_id = ? ORDER BY c.day',
  ).bind(userId).all<{ habit_id: string; day: string }>()).results;
  return habits.map((h) => ({ id: h.id, name: h.name, description: h.description, days: fromMask(h.days_mask),
    archived: !!h.archived, checks: checks.filter((c) => c.habit_id === h.id).map((c) => c.day) }));
}
