import { Hono } from 'hono';
import type { AppContext, Env } from '../lib/http';
import { ApiError, json, newId, noContent, nowIso, pathId, readJson } from '../lib/http';
import { addDays } from '../lib/dates';
import { opt, userToday } from '../lib/life';
import { Validator } from '../lib/validation';
import { requireAuth } from './auth';

/**
 * Foco (método pomodoro). O cronômetro roda no navegador; cada ciclo de foco concluído vira um registro aqui,
 * opcionalmente ligado a uma tarefa ou disciplina. Pausas não são registradas.
 */

type App = Hono<{ Bindings: Env; Variables: { userId: string } }>;

const HISTORY_DAYS = 7;

interface FocusRow {
  id: string; day: string; minutes: number; label: string | null; task_id: string | null; subject_id: string | null;
  created_at: string; task_title?: string | null; subject_name?: string | null;
}

const focusResponse = (f: FocusRow) => ({
  id: f.id, date: f.day, minutes: f.minutes, label: f.label, taskId: f.task_id, taskTitle: f.task_title ?? null,
  subjectId: f.subject_id, subjectName: f.subject_name ?? null, createdAt: f.created_at,
});

const SELECT = `SELECT f.*, t.title AS task_title, s.name AS subject_name FROM focus_sessions f
  LEFT JOIN tasks t ON t.id = f.task_id LEFT JOIN study_subjects s ON s.id = f.subject_id`;

async function requireOwned(db: D1Database, table: 'tasks' | 'study_subjects', id: string, userId: string,
  code: string, message: string) {
  if (!(await db.prepare(`SELECT 1 FROM ${table} WHERE id = ? AND user_id = ?`).bind(id, userId).first())) {
    throw ApiError.badRequest(code, message);
  }
}

/** Ciclos de hoje, minutos por dia na última semana e os registros mais recentes. */
export async function focusSummary(db: D1Database, userId: string, today: string) {
  const from = addDays(today, -(HISTORY_DAYS - 1));
  const rows = (await db.prepare(`${SELECT} WHERE f.user_id = ? AND f.day BETWEEN ? AND ?
    ORDER BY f.created_at DESC, f.rowid DESC`).bind(userId, from, today).all<FocusRow>()).results;
  const days = [];
  for (let d = from; d <= today; d = addDays(d, 1)) {
    const list = rows.filter((r) => r.day === d);
    days.push({ date: d, sessions: list.length, minutes: list.reduce((a, r) => a + r.minutes, 0) });
  }
  const t = days[days.length - 1];
  return { today: { sessions: t.sessions, minutes: t.minutes },
    week: { sessions: rows.length, minutes: rows.reduce((a, r) => a + r.minutes, 0) }, days,
    recent: rows.slice(0, 10).map(focusResponse) };
}

export function registerFocusRoutes(app: App) {
  for (const p of ['/api/focus', '/api/focus/*']) app.use(p, requireAuth);
  const db = (c: AppContext) => c.env.DB;
  const uid = (c: AppContext) => c.get('userId');

  app.get('/api/focus/summary', async (c) => json(await focusSummary(db(c), uid(c), await userToday(db(c), uid(c)))));

  app.post('/api/focus/sessions', async (c) => {
    const v = Validator.of(await readJson(c));
    const minutes = v.int('minutes', { required: 'Informe os minutos.', min: 1, max: 180, msg: 'De 1 a 180 minutos.' });
    const label = v.text('label', { max: 120, maxMsg: 'Máximo de 120 caracteres.' });
    const taskId = v.uuid('taskId');
    const subjectId = v.uuid('subjectId');
    const date = v.date('date');
    v.done();
    const today = await userToday(db(c), uid(c));
    const day = date ?? today;
    if (day > today) throw ApiError.badRequest('FUTURE_DATE', 'Registre só o foco que já aconteceu.');
    if (taskId) await requireOwned(db(c), 'tasks', taskId, uid(c), 'TASK_NOT_FOUND', 'Tarefa não encontrada.');
    if (subjectId) {
      await requireOwned(db(c), 'study_subjects', subjectId, uid(c), 'SUBJECT_NOT_FOUND', 'Disciplina não encontrada.');
    }
    const id = newId();
    await db(c).prepare(
      'INSERT INTO focus_sessions (id, user_id, day, minutes, label, task_id, subject_id, created_at) VALUES (?,?,?,?,?,?,?,?)',
    ).bind(id, uid(c), day, minutes, opt(label), taskId, subjectId, nowIso()).run();
    return json(focusResponse((await db(c).prepare(`${SELECT} WHERE f.id = ?`).bind(id).first<FocusRow>())!), 201);
  });

  app.delete('/api/focus/sessions/:id', async (c) => {
    const r = await db(c).prepare('DELETE FROM focus_sessions WHERE id = ? AND user_id = ?').bind(pathId(c), uid(c)).run();
    if (r.meta.changes !== 1) throw ApiError.notFound('FOCUS_NOT_FOUND', 'Registro de foco não encontrado.');
    return noContent();
  });
}

export async function exportFocus(db: D1Database, userId: string) {
  return (await db.prepare(`${SELECT} WHERE f.user_id = ? ORDER BY f.day DESC, f.created_at DESC`).bind(userId)
    .all<FocusRow>()).results.map(focusResponse);
}
