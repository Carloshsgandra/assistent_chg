import { Hono } from 'hono';
import type { AppContext, Env } from '../lib/http';
import { ApiError, json, newId, noContent, nowIso, pathId, readJson } from '../lib/http';
import { fromCents } from '../lib/money';
import { opt, userToday } from '../lib/life';
import { Validator } from '../lib/validation';
import { requireAuth } from './auth';

/** Carreira: competências com histórico de nível, trajetória (projetos, cursos...) e salário (versão Java). */

type App = Hono<{ Bindings: Env; Variables: { userId: string } }>;

const SKILL_KINDS = ['TECHNICAL', 'BEHAVIORAL'] as const;
const ENTRY_KINDS = ['PROJECT', 'CERTIFICATION', 'COURSE', 'EXPERIENCE', 'ACHIEVEMENT', 'INTERVIEW'] as const;
const ENTRY_STATUSES = ['PLANNED', 'IN_PROGRESS', 'DONE'] as const;
const SALARY_KINDS = ['ACTUAL', 'TARGET'] as const;

interface SkillRow {
  id: string; name: string; kind: string; level: number; target_level: number; assessed_on: string; notes: string | null;
}
interface EntryRow {
  id: string; kind: string; title: string; organization: string | null; status: string; start_date: string | null;
  end_date: string | null; url: string | null; description: string | null; portfolio: number;
}
interface SalaryRow { id: string; day: string; amount: number; kind: string; note: string | null }

const entryResponse = (e: EntryRow) => ({
  id: e.id, kind: e.kind, title: e.title, organization: e.organization, status: e.status, startDate: e.start_date,
  endDate: e.end_date, url: e.url, description: e.description, portfolio: !!e.portfolio,
});
const salaryResponse = (s: SalaryRow) => ({ id: s.id, date: s.day, amount: fromCents(s.amount), kind: s.kind,
  note: s.note });

export async function listSkills(db: D1Database, userId: string) {
  const list = (await db.prepare('SELECT * FROM career_skills WHERE user_id = ? ORDER BY name').bind(userId)
    .all<SkillRow>()).results;
  const history = (await db.prepare(
    `SELECT h.skill_id, h.day, h.level FROM career_skill_history h JOIN career_skills s ON s.id = h.skill_id
     WHERE s.user_id = ? ORDER BY h.day, h.created_at, h.rowid`,
  ).bind(userId).all<{ skill_id: string; day: string; level: number }>()).results;
  return list.map((s) => ({
    id: s.id, name: s.name, kind: s.kind, level: s.level, targetLevel: s.target_level, assessedOn: s.assessed_on,
    notes: s.notes, history: history.filter((h) => h.skill_id === s.id).map((h) => ({ date: h.day, level: h.level })),
  }));
}

/** Mais recente primeiro por data de início; sem data vai para o fim (ordem de criação, mais nova antes). */
async function listEntries(db: D1Database, userId: string, kind: string | null) {
  return (await db.prepare('SELECT * FROM career_entries WHERE user_id = ? ORDER BY created_at DESC, rowid DESC')
    .bind(userId).all<EntryRow>()).results
    .filter((e) => kind === null || e.kind === kind)
    .map((e, i) => ({ e, i }))
    .sort((a, b) => {
      if (a.e.start_date === b.e.start_date) return a.i - b.i;
      if (a.e.start_date === null) return 1;
      if (b.e.start_date === null) return -1;
      return a.e.start_date > b.e.start_date ? -1 : 1;
    })
    .map((x) => x.e);
}

const salariesOf = async (db: D1Database, userId: string) => (await db.prepare(
  'SELECT * FROM career_salary WHERE user_id = ? ORDER BY day DESC, created_at DESC, rowid DESC',
).bind(userId).all<SalaryRow>()).results;

export async function careerOverview(db: D1Database, userId: string, today: string) {
  const all = await listSkills(db, userId);
  const gaps = all.filter((s) => s.targetLevel > s.level)
    .sort((a, b) => (b.targetLevel - b.level) - (a.targetLevel - a.level) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    .slice(0, 5);
  const es = (await db.prepare('SELECT * FROM career_entries WHERE user_id = ? ORDER BY created_at DESC, rowid DESC')
    .bind(userId).all<EntryRow>()).results;
  const sal = await salariesOf(db, userId);
  const current = sal.find((r) => r.kind === 'ACTUAL' && r.day <= today) ?? null;
  const target = sal.find((r) => r.kind === 'TARGET') ?? null;
  const count = (kind: string) => es.filter((e) => e.kind === kind && e.status === 'DONE').length;
  return {
    skills: all.length, skillsAtTarget: all.filter((s) => s.level >= s.targetLevel).length, biggestGaps: gaps,
    projectsDone: count('PROJECT'), certifications: count('CERTIFICATION'),
    portfolioItems: es.filter((e) => e.portfolio).length,
    inProgress: es.filter((e) => e.status === 'IN_PROGRESS').map(entryResponse),
    currentSalary: current ? salaryResponse(current) : null, targetSalary: target ? salaryResponse(target) : null,
    gapToTarget: current && target ? fromCents(target.amount - current.amount) : null,
  };
}

function readSkill(raw: unknown) {
  const v = Validator.of(raw);
  const name = v.text('name', { required: 'Informe a competência.', max: 80, maxMsg: 'Máximo de 80 caracteres.' });
  const kind = v.oneOf('kind', SKILL_KINDS, 'Escolha o tipo.');
  const level = v.int('level', { required: 'Informe o nível atual.', min: 1, max: 5, msg: 'Nível de 1 a 5.' });
  const targetLevel = v.int('targetLevel', { required: 'Informe o nível desejado.', min: 1, max: 5, msg: 'Nível de 1 a 5.' });
  const notes = v.text('notes', { max: 5000, maxMsg: 'Máximo de 5000 caracteres.' });
  v.done();
  return { name: name!.trim(), kind: kind!, level: level!, targetLevel: targetLevel!, notes: opt(notes) };
}

function readEntry(raw: unknown) {
  const v = Validator.of(raw);
  const kind = v.oneOf('kind', ENTRY_KINDS, 'Escolha o tipo.');
  const title = v.text('title', { required: 'Informe o título.', max: 160, maxMsg: 'Máximo de 160 caracteres.' });
  const organization = v.text('organization', { max: 120, maxMsg: 'Máximo de 120 caracteres.' });
  const status = v.oneOf('status', ENTRY_STATUSES, 'Escolha a situação.');
  const startDate = v.date('startDate');
  const endDate = v.date('endDate');
  const url = v.text('url', { max: 500, maxMsg: 'Máximo de 500 caracteres.' });
  if (url !== null && !/^(https?:\/\/\S+)?$/.test(url)) v.fail('url', 'Use um link http(s).');
  const description = v.text('description', { max: 10000, maxMsg: 'Máximo de 10000 caracteres.' });
  const portfolio = v.bool('portfolio');
  v.done();
  if (startDate !== null && endDate !== null && endDate < startDate) {
    throw ApiError.badRequest('END_BEFORE_START', 'A data final deve ser igual ou posterior à inicial.');
  }
  return [kind!, title!.trim(), opt(organization), status!, startDate, endDate, opt(url), opt(description),
    portfolio ? 1 : 0] as const;
}

function readSalary(raw: unknown) {
  const v = Validator.of(raw);
  const date = v.date('date', 'Informe a data.');
  const amount = v.money('amount', { required: 'Informe o valor.', min: 1, minMsg: 'O valor deve ser positivo.',
    digitsMsg: 'Valor inválido.' });
  const kind = v.oneOf('kind', SALARY_KINDS, 'Escolha o tipo.');
  const note = v.text('note', { max: 200, maxMsg: 'Máximo de 200 caracteres.' });
  v.done();
  return [date!, amount!, kind!, opt(note)] as const;
}

export function registerCareerRoutes(app: App) {
  app.use('/api/career/*', requireAuth);
  const db = (c: AppContext) => c.env.DB;
  const uid = (c: AppContext) => c.get('userId');

  app.get('/api/career/overview', async (c) => json(await careerOverview(db(c), uid(c), await userToday(db(c), uid(c)))));

  // Competências
  const getSkill = async (c: AppContext, id: string) => {
    const s = await db(c).prepare('SELECT * FROM career_skills WHERE id = ? AND user_id = ?').bind(id, uid(c))
      .first<SkillRow>();
    if (!s) throw ApiError.notFound('SKILL_NOT_FOUND', 'Competência não encontrada.');
    return s;
  };
  const one = async (c: AppContext, id: string) => (await listSkills(db(c), uid(c))).find((s) => s.id === id)!;
  const taken = async (c: AppContext, name: string, exceptId: string) => !!(await db(c).prepare(
    'SELECT 1 FROM career_skills WHERE user_id = ? AND lower(name) = lower(?) AND id <> ?',
  ).bind(uid(c), name, exceptId).first());
  const dup = () => ApiError.conflict('SKILL_EXISTS', 'Já existe uma competência com esse nome.');
  const point = (c: AppContext, skillId: string, day: string, level: number) => db(c).prepare(
    'INSERT INTO career_skill_history (id, skill_id, day, level, created_at) VALUES (?,?,?,?,?)',
  ).bind(newId(), skillId, day, level, nowIso());

  app.get('/api/career/skills', async (c) => json(await listSkills(db(c), uid(c))));
  app.post('/api/career/skills', async (c) => {
    const s = readSkill(await readJson(c));
    if (await taken(c, s.name, '')) throw dup();
    const today = await userToday(db(c), uid(c));
    const id = newId();
    const now = nowIso();
    await db(c).batch([
      db(c).prepare(`INSERT INTO career_skills (id, user_id, name, kind, level, target_level, assessed_on, notes, created_at,
        updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)`).bind(id, uid(c), s.name, s.kind, s.level, s.targetLevel, today, s.notes, now, now),
      point(c, id, today, s.level),
    ]);
    return json(await one(c, id), 201);
  });
  app.put('/api/career/skills/:id', async (c) => {
    const id = pathId(c);
    const body = await readJson(c);
    const current = await getSkill(c, id);
    const s = readSkill(body);
    if (await taken(c, s.name, id)) throw dup();
    const today = await userToday(db(c), uid(c));
    const changed = current.level !== s.level; // nível novo vira um ponto no histórico
    const stmts = [db(c).prepare(`UPDATE career_skills SET name = ?, kind = ?, level = ?, target_level = ?, notes = ?,
      assessed_on = ?, updated_at = ? WHERE id = ?`).bind(s.name, s.kind, s.level, s.targetLevel, s.notes,
      changed ? today : current.assessed_on, nowIso(), id)];
    if (changed) stmts.push(point(c, id, today, s.level));
    await db(c).batch(stmts);
    return json(await one(c, id));
  });
  app.delete('/api/career/skills/:id', async (c) => {
    const s = await getSkill(c, pathId(c));
    await db(c).prepare('DELETE FROM career_skills WHERE id = ?').bind(s.id).run();
    return noContent();
  });

  // Trajetória
  const E_COLS = 'kind, title, organization, status, start_date, end_date, url, description, portfolio';
  const getEntry = async (c: AppContext, id: string) => {
    const e = await db(c).prepare('SELECT * FROM career_entries WHERE id = ? AND user_id = ?').bind(id, uid(c))
      .first<EntryRow>();
    if (!e) throw ApiError.notFound('ENTRY_NOT_FOUND', 'Registro não encontrado.');
    return e;
  };
  app.get('/api/career/entries', async (c) => {
    const kind = c.req.query('kind') || null;
    if (kind !== null && !(ENTRY_KINDS as readonly string[]).includes(kind)) {
      throw ApiError.badRequest('INVALID_PARAMETER', 'Parâmetro inválido: kind.');
    }
    return json((await listEntries(db(c), uid(c), kind)).map(entryResponse));
  });
  app.post('/api/career/entries', async (c) => {
    const vals = readEntry(await readJson(c));
    const id = newId();
    await db(c).prepare(`INSERT INTO career_entries (id, user_id, ${E_COLS}, created_at, updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(id, uid(c), ...vals, nowIso(), nowIso()).run();
    return json(entryResponse(await getEntry(c, id)), 201);
  });
  app.put('/api/career/entries/:id', async (c) => {
    const id = pathId(c);
    const vals = readEntry(await readJson(c));
    await getEntry(c, id);
    await db(c).prepare(`UPDATE career_entries SET ${E_COLS.split(', ').map((x) => `${x} = ?`).join(', ')},
      updated_at = ? WHERE id = ?`).bind(...vals, nowIso(), id).run();
    return json(entryResponse(await getEntry(c, id)));
  });
  app.delete('/api/career/entries/:id', async (c) => {
    const e = await getEntry(c, pathId(c));
    await db(c).prepare('DELETE FROM career_entries WHERE id = ?').bind(e.id).run();
    return noContent();
  });

  // Salário
  const getSalary = async (c: AppContext, id: string) => {
    const s = await db(c).prepare('SELECT * FROM career_salary WHERE id = ? AND user_id = ?').bind(id, uid(c))
      .first<SalaryRow>();
    if (!s) throw ApiError.notFound('SALARY_NOT_FOUND', 'Registro de salário não encontrado.');
    return s;
  };
  app.get('/api/career/salaries', async (c) => json((await salariesOf(db(c), uid(c))).map(salaryResponse)));
  app.post('/api/career/salaries', async (c) => {
    const vals = readSalary(await readJson(c));
    const id = newId();
    await db(c).prepare(`INSERT INTO career_salary (id, user_id, day, amount, kind, note, created_at, updated_at)
      VALUES (?,?,?,?,?,?,?,?)`).bind(id, uid(c), ...vals, nowIso(), nowIso()).run();
    return json(salaryResponse(await getSalary(c, id)), 201);
  });
  app.put('/api/career/salaries/:id', async (c) => {
    const id = pathId(c);
    const vals = readSalary(await readJson(c));
    await getSalary(c, id);
    await db(c).prepare('UPDATE career_salary SET day = ?, amount = ?, kind = ?, note = ?, updated_at = ? WHERE id = ?')
      .bind(...vals, nowIso(), id).run();
    return json(salaryResponse(await getSalary(c, id)));
  });
  app.delete('/api/career/salaries/:id', async (c) => {
    const s = await getSalary(c, pathId(c));
    await db(c).prepare('DELETE FROM career_salary WHERE id = ?').bind(s.id).run();
    return noContent();
  });
}

export async function exportCareer(db: D1Database, userId: string) {
  return { skills: await listSkills(db, userId), entries: (await listEntries(db, userId, null)).map(entryResponse),
    salaries: (await salariesOf(db, userId)).map(salaryResponse) };
}
