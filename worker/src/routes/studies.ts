import { Hono } from 'hono';
import type { AppContext, Env } from '../lib/http';
import { ApiError, isUuid, json, newId, noContent, nowIso, pathId, readJson } from '../lib/http';
import { addDays } from '../lib/dates';
import { dateRange, fromHundredths, hundredths, mondayOf, opt, queryDate, userToday } from '../lib/life';
import { Validator } from '../lib/validation';
import { requireAuth } from './auth';

/** Estudos: disciplinas, sessões com revisão espaçada, provas/trabalhos e materiais (versão Java). */

type App = Hono<{ Bindings: Env; Variables: { userId: string } }>;

const SUBJECT_KINDS = ['COLLEGE', 'PROGRAMMING', 'LANGUAGE', 'OTHER'] as const;
const ASSESSMENT_KINDS = ['EXAM', 'ASSIGNMENT', 'PRESENTATION', 'PROJECT', 'OTHER'] as const;
const SESSION_KINDS = ['STUDY', 'PRACTICE', 'PROJECT', 'REVIEW'] as const;
const REVIEW_INTERVALS = [1, 7, 30];
const PROGRAMMING_AREAS = ['Java', 'Spring Boot', 'REST APIs', 'Angular', 'SQL', 'Git e GitHub',
  'Arquitetura de software', 'Testes de software', 'Inglês técnico'];
const WEEKS = 8;
const UPCOMING_DAYS = 30;
export const ASSESSMENT_SOON_DAYS = 3;

interface SubjectRow {
  id: string; name: string; kind: string; term: string | null; teacher: string | null;
  weekly_goal_minutes: number | null; level: number | null; target_level: number | null; archived: number;
  notes: string | null;
}
interface AssessmentRow {
  id: string; subject_id: string; kind: string; title: string; due_date: string; weight: number | null;
  grade: number | null; max_grade: number | null; done: number; notes: string | null;
}
interface SessionRow {
  id: string; subject_id: string; day: string; minutes: number; kind: string; content: string; notes: string | null;
}
interface ReviewRow { id: string; session_id: string; due_date: string; done_at: string | null }
interface MaterialRow { id: string; subject_id: string; title: string; url: string | null; notes: string | null }

export const subjectResponse = (s: SubjectRow) => ({
  id: s.id, name: s.name, kind: s.kind, term: s.term, teacher: s.teacher, weeklyGoalMinutes: s.weekly_goal_minutes,
  level: s.level, targetLevel: s.target_level, archived: !!s.archived, notes: s.notes,
});
const assessmentResponse = (a: AssessmentRow, byId: Map<string, SubjectRow>, today: string) => ({
  id: a.id, subjectId: a.subject_id, subjectName: byId.get(a.subject_id)?.name ?? null, kind: a.kind, title: a.title,
  dueDate: a.due_date, weight: fromHundredths(a.weight), grade: fromHundredths(a.grade),
  maxGrade: fromHundredths(a.max_grade), done: !!a.done, notes: a.notes, overdue: !a.done && a.due_date < today,
});
const materialResponse = (m: MaterialRow) => ({ id: m.id, subjectId: m.subject_id, title: m.title, url: m.url,
  notes: m.notes });

const subjectsOf = async (db: D1Database, userId: string) => (await db.prepare(
  'SELECT * FROM study_subjects WHERE user_id = ? ORDER BY name COLLATE NOCASE, name',
).bind(userId).all<SubjectRow>()).results;
const byIdOf = async (db: D1Database, userId: string) => new Map((await subjectsOf(db, userId)).map((s) => [s.id, s]));
export const assessmentsOf = async (db: D1Database, userId: string) => (await db.prepare(
  'SELECT * FROM study_assessments WHERE user_id = ? ORDER BY due_date, created_at, rowid',
).bind(userId).all<AssessmentRow>()).results;
const sessionsBetween = async (db: D1Database, userId: string, from: string, to: string) => (await db.prepare(
  'SELECT * FROM study_sessions WHERE user_id = ? AND day BETWEEN ? AND ? ORDER BY day DESC, created_at DESC, rowid DESC',
).bind(userId, from, to).all<SessionRow>()).results;
export const pendingReviews = async (db: D1Database, userId: string, until: string) => (await db.prepare(
  'SELECT * FROM study_reviews WHERE user_id = ? AND done_at IS NULL AND due_date <= ? ORDER BY due_date, rowid',
).bind(userId, until).all<ReviewRow>()).results;

/** Disciplina de outra entidade (sessão, prova, material): ausente vira 400, como na versão Java. */
async function subjectForReference(db: D1Database, userId: string, id: string) {
  if (!(await db.prepare('SELECT 1 FROM study_subjects WHERE id = ? AND user_id = ?').bind(id, userId).first())) {
    throw ApiError.badRequest('SUBJECT_NOT_FOUND', 'Disciplina não encontrada.');
  }
}

async function sessionResponses(db: D1Database, userId: string, list: SessionRow[]) {
  if (list.length === 0) return [];
  const byId = await byIdOf(db, userId);
  const pending = (await db.prepare(
    `SELECT session_id, COUNT(*) AS n FROM study_reviews WHERE done_at IS NULL
       AND session_id IN (${list.map(() => '?').join(',')}) GROUP BY session_id`,
  ).bind(...list.map((s) => s.id)).all<{ session_id: string; n: number }>()).results;
  return list.map((s) => ({
    id: s.id, subjectId: s.subject_id, subjectName: byId.get(s.subject_id)?.name ?? null, date: s.day,
    minutes: s.minutes, kind: s.kind, content: s.content, notes: s.notes,
    pendingReviews: pending.find((p) => p.session_id === s.id)?.n ?? 0,
  }));
}

/** Sessões do período com o nome da disciplina (revisão e relatórios). */
export async function sessionsBetweenWithSubjects(db: D1Database, userId: string, from: string, to: string) {
  const byId = await byIdOf(db, userId);
  return (await sessionsBetween(db, userId, from, to)).map((s) => ({ date: s.day, minutes: s.minutes,
    subjectName: byId.get(s.subject_id)?.name ?? null }));
}

export async function reviewsDue(db: D1Database, userId: string, today: string) {
  const due = await pendingReviews(db, userId, today);
  if (due.length === 0) return [];
  const sessions = (await db.prepare(
    `SELECT * FROM study_sessions WHERE id IN (${[...new Set(due.map((r) => r.session_id))].map(() => '?').join(',')})`,
  ).bind(...new Set(due.map((r) => r.session_id))).all<SessionRow>()).results;
  const byId = await byIdOf(db, userId);
  return due.map((r) => {
    const s = sessions.find((x) => x.id === r.session_id)!;
    return { id: r.id, sessionId: s.id, subjectId: s.subject_id, subjectName: byId.get(s.subject_id)?.name ?? null,
      content: s.content, dueDate: r.due_date, overdue: r.due_date < today };
  });
}

/** Média ponderada das notas, normalizada para 0..10, com 1 casa. */
function average(list: AssessmentRow[]): number | null {
  let sum = 0;
  let weights = 0;
  for (const a of list) {
    if (a.grade === null || a.max_grade === null) continue;
    const w = a.weight ?? 100;
    sum += ((a.grade * 10) / a.max_grade) * w;
    weights += w;
  }
  return weights === 0 ? null : Math.round((sum / weights) * 10 + 1e-9) / 10;
}

export async function studyOverview(db: D1Database, userId: string, today: string) {
  const weekStart = mondayOf(today);
  const firstWeek = addDays(weekStart, -7 * (WEEKS - 1));
  const from = firstWeek < addDays(today, -27) ? firstWeek : addDays(today, -27);
  const recent = await sessionsBetween(db, userId, from, today);
  const subjects = await subjectsOf(db, userId);
  const byId = new Map(subjects.map((s) => [s.id, s]));
  const all = await assessmentsOf(db, userId);
  const materials = (await db.prepare('SELECT subject_id, COUNT(*) AS n FROM study_materials WHERE user_id = ? GROUP BY subject_id')
    .bind(userId).all<{ subject_id: string; n: number }>()).results;
  const minutes = (sid: string, a: string, b: string) =>
    recent.filter((s) => s.subject_id === sid && s.day >= a && s.day <= b).reduce((x, s) => x + s.minutes, 0);
  const active = subjects.filter((s) => !s.archived)
    .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
  const stats = active.map((s) => {
    const of = all.filter((a) => a.subject_id === s.id);
    const next = of.find((a) => !a.done);
    return { subject: subjectResponse(s), minutesThisWeek: minutes(s.id, weekStart, today),
      weeklyGoalMinutes: s.weekly_goal_minutes, minutesLast28Days: minutes(s.id, addDays(today, -27), today),
      average: average(of), nextAssessment: next ? assessmentResponse(next, byId, today) : null,
      materials: materials.find((m) => m.subject_id === s.id)?.n ?? 0 };
  });
  const weeks = [];
  for (let w = firstWeek; w <= weekStart; w = addDays(w, 7)) {
    const end = addDays(w, 6);
    weeks.push({ weekStart: w, minutes: recent.filter((s) => s.day >= w && s.day <= end).reduce((x, s) => x + s.minutes, 0) });
  }
  const gaps = active.filter((s) => s.level !== null && s.target_level !== null && s.target_level > s.level)
    .map((s, i) => ({ s, i }))
    .sort((a, b) => (b.s.target_level! - b.s.level!) - (a.s.target_level! - a.s.level!) || a.i - b.i)
    .map((x) => subjectResponse(x.s));
  return {
    weekStart, minutesThisWeek: stats.reduce((x, s) => x + s.minutesThisWeek, 0),
    goalThisWeek: stats.reduce((x, s) => x + (s.weeklyGoalMinutes ?? 0), 0), subjects: stats,
    upcoming: all.filter((a) => !a.done && a.due_date <= addDays(today, UPCOMING_DAYS))
      .map((a) => assessmentResponse(a, byId, today)),
    reviewsDue: await reviewsDue(db, userId, today), weeks, gaps,
  };
}

function readSubject(raw: unknown) {
  const v = Validator.of(raw);
  const name = v.text('name', { required: 'Informe o nome.', max: 120, maxMsg: 'Máximo de 120 caracteres.' });
  const kind = v.oneOf('kind', SUBJECT_KINDS, 'Escolha o tipo.');
  const term = v.text('term', { max: 40, maxMsg: 'Máximo de 40 caracteres.' });
  const teacher = v.text('teacher', { max: 120, maxMsg: 'Máximo de 120 caracteres.' });
  const goal = v.int('weeklyGoalMinutes', { min: 1, max: 10080, msg: 'Meta semanal inválida.' });
  const level = v.int('level', { min: 0, max: 5, msg: 'Nível de 0 a 5.' });
  const targetLevel = v.int('targetLevel', { min: 0, max: 5, msg: 'Nível de 0 a 5.' });
  const archived = v.bool('archived');
  const notes = v.text('notes', { max: 5000, maxMsg: 'Máximo de 5000 caracteres.' });
  v.done();
  if (level !== null && targetLevel !== null && targetLevel < level) {
    throw ApiError.badRequest('TARGET_BELOW_LEVEL', 'O nível desejado deve ser igual ou maior que o atual.');
  }
  return [name!.trim(), kind!, opt(term), opt(teacher), goal, level, targetLevel, archived ? 1 : 0, opt(notes)] as const;
}

async function nameTaken(db: D1Database, userId: string, name: string, exceptId: string | null) {
  return !!(await db.prepare('SELECT 1 FROM study_subjects WHERE user_id = ? AND lower(name) = lower(?) AND id <> ?')
    .bind(userId, name, exceptId ?? '').first());
}
const duplicate = () => ApiError.conflict('SUBJECT_EXISTS', 'Já existe uma disciplina com esse nome.');

function subjectIdParam(c: AppContext): string | null {
  const s = c.req.query('subjectId') || null;
  if (s !== null && !isUuid(s)) throw ApiError.badRequest('INVALID_PARAMETER', 'Parâmetro inválido: subjectId.');
  return s?.toLowerCase() ?? null;
}

export function registerStudyRoutes(app: App) {
  app.use('/api/studies/*', requireAuth);
  const db = (c: AppContext) => c.env.DB;
  const uid = (c: AppContext) => c.get('userId');
  const today = (c: AppContext) => userToday(db(c), uid(c));
  const now = nowIso;

  app.get('/api/studies/overview', async (c) => json(await studyOverview(db(c), uid(c), await today(c))));

  // Disciplinas
  const SUBJECT_COLS = 'name, kind, term, teacher, weekly_goal_minutes, level, target_level, archived, notes';
  const getSubject = async (c: AppContext, id: string) => {
    const s = await db(c).prepare('SELECT * FROM study_subjects WHERE id = ? AND user_id = ?').bind(id, uid(c))
      .first<SubjectRow>();
    if (!s) throw ApiError.notFound('SUBJECT_NOT_FOUND', 'Disciplina não encontrada.');
    return s;
  };
  const insertSubject = (c: AppContext, vals: readonly unknown[]) => {
    const id = newId();
    return { id, stmt: db(c).prepare(
      `INSERT INTO study_subjects (id, user_id, ${SUBJECT_COLS}, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    ).bind(id, uid(c), ...vals, now(), now()) };
  };
  app.get('/api/studies/subjects', async (c) => json((await subjectsOf(db(c), uid(c))).map(subjectResponse)));
  app.post('/api/studies/subjects', async (c) => {
    const vals = readSubject(await readJson(c));
    if (await nameTaken(db(c), uid(c), vals[0], null)) throw duplicate();
    const { id, stmt } = insertSubject(c, vals);
    await stmt.run();
    return json(subjectResponse(await getSubject(c, id)), 201);
  });
  app.post('/api/studies/subjects/programming-areas', async (c) => {
    const existing = new Set((await subjectsOf(db(c), uid(c))).map((s) => s.name.toLowerCase()));
    const missing = PROGRAMMING_AREAS.filter((n) => !existing.has(n.toLowerCase()));
    if (missing.length === 0) throw ApiError.conflict('AREAS_EXIST', 'As áreas de programação já foram criadas.');
    await db(c).batch(missing.map((n) => insertSubject(c, [n, 'PROGRAMMING', null, null, null, null, null, 0, null]).stmt));
    return json((await subjectsOf(db(c), uid(c))).map(subjectResponse), 201);
  });
  app.put('/api/studies/subjects/:id', async (c) => {
    const id = pathId(c);
    const body = await readJson(c);
    await getSubject(c, id);
    const vals = readSubject(body);
    if (await nameTaken(db(c), uid(c), vals[0], id)) throw duplicate();
    await db(c).prepare(`UPDATE study_subjects SET ${SUBJECT_COLS.split(', ').map((x) => `${x} = ?`).join(', ')},
      updated_at = ? WHERE id = ?`).bind(...vals, now(), id).run();
    return json(subjectResponse(await getSubject(c, id)));
  });
  app.delete('/api/studies/subjects/:id', async (c) => {
    const s = await getSubject(c, pathId(c));
    await db(c).prepare('DELETE FROM study_subjects WHERE id = ?').bind(s.id).run();
    return noContent();
  });

  // Provas e trabalhos
  const readAssessment = async (c: AppContext, raw: unknown) => {
    const v = Validator.of(raw);
    const subjectId = v.uuid('subjectId', 'Informe a disciplina.');
    const kind = v.oneOf('kind', ASSESSMENT_KINDS, 'Escolha o tipo.');
    const title = v.text('title', { required: 'Informe o título.', max: 160, maxMsg: 'Máximo de 160 caracteres.' });
    const dueDate = v.date('dueDate', 'Informe a data.');
    const weight = hundredths(v, 'weight', { msg: 'Peso inválido.', digitsMsg: 'Peso inválido.', min: 1, max: 99999 });
    const grade = hundredths(v, 'grade', { msg: 'Nota inválida.', digitsMsg: 'Nota inválida.', min: 0, max: 999999 });
    const maxGrade = hundredths(v, 'maxGrade', { msg: 'Nota máxima inválida.', digitsMsg: 'Nota máxima inválida.', min: 1, max: 999999 });
    const done = v.bool('done');
    const notes = v.text('notes', { max: 5000, maxMsg: 'Máximo de 5000 caracteres.' });
    v.done();
    await subjectForReference(db(c), uid(c), subjectId!);
    if (grade !== null && maxGrade === null) {
      throw ApiError.badRequest('MAX_GRADE_REQUIRED', 'Informe a nota máxima para registrar a nota.');
    }
    if (grade !== null && grade > maxGrade!) {
      throw ApiError.badRequest('GRADE_ABOVE_MAX', 'A nota não pode ser maior que a nota máxima.');
    }
    // Ter nota implica estar concluída.
    return [subjectId!, kind!, title!.trim(), dueDate!, weight, grade, maxGrade, done || grade !== null ? 1 : 0, opt(notes)] as const;
  };
  const A_COLS = 'subject_id, kind, title, due_date, weight, grade, max_grade, done, notes';
  const getAssessment = async (c: AppContext, id: string) => {
    const a = await db(c).prepare('SELECT * FROM study_assessments WHERE id = ? AND user_id = ?').bind(id, uid(c))
      .first<AssessmentRow>();
    if (!a) throw ApiError.notFound('ASSESSMENT_NOT_FOUND', 'Avaliação não encontrada.');
    return a;
  };
  const assessmentOut = async (c: AppContext, id: string) =>
    assessmentResponse(await getAssessment(c, id), await byIdOf(db(c), uid(c)), await today(c));
  app.get('/api/studies/assessments', async (c) => {
    const sid = subjectIdParam(c);
    const byId = await byIdOf(db(c), uid(c));
    const t = await today(c);
    return json((await assessmentsOf(db(c), uid(c))).filter((a) => sid === null || a.subject_id === sid)
      .map((a) => assessmentResponse(a, byId, t)));
  });
  app.post('/api/studies/assessments', async (c) => {
    const vals = await readAssessment(c, await readJson(c));
    const id = newId();
    await db(c).prepare(`INSERT INTO study_assessments (id, user_id, ${A_COLS}, created_at, updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(id, uid(c), ...vals, now(), now()).run();
    return json(await assessmentOut(c, id), 201);
  });
  app.put('/api/studies/assessments/:id', async (c) => {
    const id = pathId(c);
    const vals = await readAssessment(c, await readJson(c));
    await getAssessment(c, id);
    await db(c).prepare(`UPDATE study_assessments SET ${A_COLS.split(', ').map((x) => `${x} = ?`).join(', ')},
      updated_at = ? WHERE id = ?`).bind(...vals, now(), id).run();
    return json(await assessmentOut(c, id));
  });
  app.delete('/api/studies/assessments/:id', async (c) => {
    const a = await getAssessment(c, pathId(c));
    await db(c).prepare('DELETE FROM study_assessments WHERE id = ?').bind(a.id).run();
    return noContent();
  });

  // Sessões de estudo
  const readSession = async (c: AppContext, raw: unknown) => {
    const v = Validator.of(raw);
    const subjectId = v.uuid('subjectId', 'Informe a disciplina.');
    const date = v.date('date');
    const minutes = v.int('minutes', { required: 'Informe os minutos.', min: 1, max: 1440, msg: 'De 1 a 1440 minutos.' });
    const kind = v.oneOf('kind', SESSION_KINDS, 'Escolha o tipo.');
    const content = v.text('content', { required: 'O que foi estudado?', max: 300, maxMsg: 'Máximo de 300 caracteres.' });
    const notes = v.text('notes', { max: 5000, maxMsg: 'Máximo de 5000 caracteres.' });
    const scheduleReviews = v.bool('scheduleReviews');
    v.done();
    await subjectForReference(db(c), uid(c), subjectId!);
    const t = await today(c);
    const day = date ?? t;
    if (day > t) throw ApiError.badRequest('FUTURE_DATE', 'Registre só o que já foi estudado.');
    return { vals: [subjectId!, day, minutes!, kind!, content!.trim(), opt(notes)] as const, scheduleReviews };
  };
  const getSession = async (c: AppContext, id: string) => {
    const s = await db(c).prepare('SELECT * FROM study_sessions WHERE id = ? AND user_id = ?').bind(id, uid(c))
      .first<SessionRow>();
    if (!s) throw ApiError.notFound('SESSION_NOT_FOUND', 'Sessão não encontrada.');
    return s;
  };
  app.get('/api/studies/sessions', async (c) => {
    const t = await today(c);
    const r = dateRange(queryDate(c, 'from') ?? addDays(t, -29), queryDate(c, 'to') ?? t, 366);
    const sid = subjectIdParam(c);
    const list = (await sessionsBetween(db(c), uid(c), r.from, r.to)).filter((s) => sid === null || s.subject_id === sid);
    return json(await sessionResponses(db(c), uid(c), list));
  });
  app.post('/api/studies/sessions', async (c) => {
    const { vals, scheduleReviews } = await readSession(c, await readJson(c));
    const id = newId();
    const stmts = [db(c).prepare(`INSERT INTO study_sessions (id, user_id, subject_id, day, minutes, kind, content, notes,
      created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)`).bind(id, uid(c), ...vals, now(), now())];
    if (scheduleReviews) {
      for (const days of REVIEW_INTERVALS) {
        stmts.push(db(c).prepare('INSERT INTO study_reviews (id, user_id, session_id, due_date, created_at) VALUES (?,?,?,?,?)')
          .bind(newId(), uid(c), id, addDays(vals[1], days), now()));
      }
    }
    await db(c).batch(stmts);
    return json((await sessionResponses(db(c), uid(c), [await getSession(c, id)]))[0], 201);
  });
  app.put('/api/studies/sessions/:id', async (c) => {
    const id = pathId(c);
    const { vals } = await readSession(c, await readJson(c));
    await getSession(c, id);
    await db(c).prepare(`UPDATE study_sessions SET subject_id = ?, day = ?, minutes = ?, kind = ?, content = ?, notes = ?,
      updated_at = ? WHERE id = ?`).bind(...vals, now(), id).run();
    return json((await sessionResponses(db(c), uid(c), [await getSession(c, id)]))[0]);
  });
  app.delete('/api/studies/sessions/:id', async (c) => {
    const s = await getSession(c, pathId(c));
    await db(c).prepare('DELETE FROM study_sessions WHERE id = ?').bind(s.id).run();
    return noContent();
  });

  // Revisões espaçadas
  app.get('/api/studies/reviews', async (c) => json(await reviewsDue(db(c), uid(c), await today(c))));
  app.post('/api/studies/reviews/:id/complete', async (c) => {
    const r = await db(c).prepare('SELECT * FROM study_reviews WHERE id = ? AND user_id = ?').bind(pathId(c), uid(c))
      .first<ReviewRow>();
    if (!r) throw ApiError.notFound('REVIEW_NOT_FOUND', 'Revisão não encontrada.');
    const u = await db(c).prepare('UPDATE study_reviews SET done_at = ? WHERE id = ? AND done_at IS NULL').bind(now(), r.id).run();
    if (u.meta.changes !== 1) throw ApiError.conflict('REVIEW_DONE', 'Esta revisão já foi feita.');
    return noContent();
  });

  // Materiais
  const readMaterial = async (c: AppContext, raw: unknown) => {
    const v = Validator.of(raw);
    const subjectId = v.uuid('subjectId', 'Informe a disciplina.');
    const title = v.text('title', { required: 'Informe o título.', max: 160, maxMsg: 'Máximo de 160 caracteres.' });
    const url = v.text('url', { max: 500, maxMsg: 'Máximo de 500 caracteres.' });
    if (url !== null && !/^(https?:\/\/\S+)?$/.test(url)) v.fail('url', 'Use um link http(s).');
    const notes = v.text('notes', { max: 5000, maxMsg: 'Máximo de 5000 caracteres.' });
    v.done();
    await subjectForReference(db(c), uid(c), subjectId!);
    return [subjectId!, title!.trim(), opt(url), opt(notes)] as const;
  };
  const getMaterial = async (c: AppContext, id: string) => {
    const m = await db(c).prepare('SELECT * FROM study_materials WHERE id = ? AND user_id = ?').bind(id, uid(c))
      .first<MaterialRow>();
    if (!m) throw ApiError.notFound('MATERIAL_NOT_FOUND', 'Material não encontrado.');
    return m;
  };
  app.get('/api/studies/materials', async (c) => json((await db(c).prepare(
    'SELECT * FROM study_materials WHERE user_id = ? ORDER BY created_at, rowid',
  ).bind(uid(c)).all<MaterialRow>()).results.map(materialResponse)));
  app.post('/api/studies/materials', async (c) => {
    const vals = await readMaterial(c, await readJson(c));
    const id = newId();
    await db(c).prepare(`INSERT INTO study_materials (id, user_id, subject_id, title, url, notes, created_at, updated_at)
      VALUES (?,?,?,?,?,?,?,?)`).bind(id, uid(c), ...vals, now(), now()).run();
    return json(materialResponse(await getMaterial(c, id)), 201);
  });
  app.put('/api/studies/materials/:id', async (c) => {
    const id = pathId(c);
    const vals = await readMaterial(c, await readJson(c));
    await getMaterial(c, id);
    await db(c).prepare('UPDATE study_materials SET subject_id = ?, title = ?, url = ?, notes = ?, updated_at = ? WHERE id = ?')
      .bind(...vals, now(), id).run();
    return json(materialResponse(await getMaterial(c, id)));
  });
  app.delete('/api/studies/materials/:id', async (c) => {
    const m = await getMaterial(c, pathId(c));
    await db(c).prepare('DELETE FROM study_materials WHERE id = ?').bind(m.id).run();
    return noContent();
  });
}

export async function exportStudies(db: D1Database, userId: string, today: string) {
  const subjects = await subjectsOf(db, userId);
  const byId = new Map(subjects.map((s) => [s.id, s]));
  const all = async <T>(sql: string) => (await db.prepare(sql).bind(userId).all<T>()).results;
  return {
    subjects: subjects.map(subjectResponse),
    assessments: (await assessmentsOf(db, userId)).map((a) => assessmentResponse(a, byId, today)),
    sessions: (await all<SessionRow>('SELECT * FROM study_sessions WHERE user_id = ? ORDER BY day DESC')).map((s) => ({
      id: s.id, subjectId: s.subject_id, subject: byId.get(s.subject_id)?.name ?? null, date: s.day, minutes: s.minutes,
      kind: s.kind, content: s.content })),
    reviews: (await all<ReviewRow>('SELECT * FROM study_reviews WHERE user_id = ?')).map((r) => ({
      sessionId: r.session_id, dueDate: r.due_date, done: r.done_at !== null })),
    materials: (await all<MaterialRow>('SELECT * FROM study_materials WHERE user_id = ? ORDER BY created_at')).map(materialResponse),
  };
}
