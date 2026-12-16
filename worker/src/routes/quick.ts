import { Hono } from 'hono';
import type { Env } from '../lib/http';
import { ApiError, json, newId, noContent, nowIso, pathId, readJson, userContext, type AppContext }
  from '../lib/http';
import { firstDay, lastDay, monthOf, todayIn } from '../lib/dates';
import { newToken, sha256Hex } from '../lib/crypto';
import { fromCents } from '../lib/money';
import { Validator } from '../lib/validation';
import { currentUser, requireAuth } from './auth';

/** API do widget do iPhone, autenticada pela chave do atalho (sem sessão), e a gestão das chaves. */

type App = Hono<{ Bindings: Env; Variables: { userId: string } }>;
type Kind = 'INCOME' | 'EXPENSE';
const KINDS = ['INCOME', 'EXPENSE'] as const;
const MAX_KEYS = 5;

interface KeyRow { id: string; name: string; created_at: string; last_used_at: string | null }
interface EntryRow { kind: Kind; description: string; amount_cents: number }

const invalidKey = () => ApiError.unauthorized('INVALID_KEY', 'Chave inválida ou revogada.');

/** Contexto do dono da chave; 401 se ela não existir. */
async function authenticate(c: AppContext): Promise<AppContext> {
  const key = (c.req.header('X-Atalho-Key') ?? '').trim();
  if (!key || key.length > 100) throw invalidKey();
  const row = await c.env.DB.prepare(
    'UPDATE fin_shortcut_keys SET last_used_at = ? WHERE key_hash = ? RETURNING user_id',
  ).bind(nowIso(), await sha256Hex(key)).first<{ user_id: string }>();
  if (!row) throw invalidKey();
  return userContext(c.env, row.user_id);
}

const today = async (c: AppContext) => todayIn((await currentUser(c)).timezone);

/** Recebido, pago, previsto e gasto de hoje em uma consulta só. */
async function totals(c: AppContext, t0: string) {
  const m = monthOf(t0);
  const row = await c.env.DB.prepare(
    `SELECT
      COALESCE(SUM(CASE WHEN due_date BETWEEN ?2 AND ?3 AND kind = 'INCOME' THEN paid_cents END), 0) AS income,
      COALESCE(SUM(CASE WHEN due_date BETWEEN ?2 AND ?3 AND kind = 'EXPENSE' THEN paid_cents END), 0) AS expense,
      COALESCE(SUM(CASE WHEN due_date BETWEEN ?2 AND ?3 THEN
        (CASE kind WHEN 'INCOME' THEN 1 ELSE -1 END) * COALESCE(paid_cents, amount_cents) END), 0) AS projected,
      COALESCE(SUM(CASE WHEN paid_date = ?4 AND kind = 'EXPENSE' THEN paid_cents END), 0) AS today
     FROM fin_transactions WHERE user_id = ?1 AND (due_date BETWEEN ?2 AND ?3 OR paid_date = ?4)`,
  ).bind(c.get('userId'), firstDay(m), lastDay(m), t0)
    .first<{ income: number; expense: number; projected: number; today: number }>();
  return row!;
}

function readEntry(raw: unknown) {
  const v = Validator.of(raw);
  const kind = v.oneOf('kind', KINDS, 'Escolha receita ou despesa.');
  const amount = v.money('amount', { required: 'Informe o valor.', min: 1 });
  const description = v.text('description', { max: 160 });
  const categoryId = v.uuid('categoryId');
  const date = v.date('date');
  const requestId = v.text('requestId', { max: 64, maxMsg: 'Identificador longo demais.' });
  v.done();
  return { kind: kind!, amount: amount!, description: (description ?? '').trim(), categoryId, date,
    requestId: requestId?.trim() || null };
}

async function byRequestId(c: AppContext, requestId: string): Promise<EntryRow | null> {
  return c.env.DB.prepare(
    'SELECT kind, description, amount_cents FROM fin_transactions WHERE user_id = ? AND client_ref = ?',
  ).bind(c.get('userId'), requestId).first<EntryRow>();
}

/** Data até hoje entra como paga/recebida; data futura fica pendente. */
async function addEntry(c: AppContext, e: ReturnType<typeof readEntry>) {
  const t0 = await today(c);
  const result = async (row: EntryRow, duplicate: boolean) => {
    const t = await totals(c, t0);
    return { description: row.description, amount: fromCents(row.amount_cents), kind: row.kind, duplicate,
      balance: fromCents(t.income - t.expense) };
  };
  const existing = e.requestId ? await byRequestId(c, e.requestId) : null;
  if (existing) return result(existing, true);

  let categoryName: string | null = null;
  if (e.categoryId) {
    const cat = await c.env.DB.prepare('SELECT name, kind FROM fin_categories WHERE id = ? AND user_id = ?')
      .bind(e.categoryId, c.get('userId')).first<{ name: string; kind: Kind }>();
    if (!cat) throw ApiError.badRequest('CATEGORY_NOT_FOUND', 'Categoria não encontrada.');
    if (cat.kind !== e.kind) {
      throw ApiError.badRequest('CATEGORY_KIND', 'A categoria não é do mesmo tipo do lançamento.');
    }
    categoryName = cat.name;
  }
  const description = e.description || categoryName || (e.kind === 'INCOME' ? 'Entrada' : 'Gasto');
  const date = e.date ?? t0;
  const paid = date <= t0;
  const now = nowIso();
  try {
    await c.env.DB.prepare(
      `INSERT INTO fin_transactions (id, user_id, kind, description, amount_cents, due_date, paid_cents, paid_date,
        category_id, fixed, client_ref, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,0,?,?,?)`,
    ).bind(newId(), c.get('userId'), e.kind, description, e.amount, date, paid ? e.amount : null, paid ? date : null,
      e.categoryId, e.requestId, now, now).run();
  } catch (error) {
    // Dois envios simultâneos com o mesmo requestId: o segundo devolve o que já foi gravado.
    const saved = e.requestId ? await byRequestId(c, e.requestId) : null;
    if (saved) return result(saved, true);
    throw error;
  }
  return result({ kind: e.kind, description, amount_cents: e.amount }, false);
}

async function overview(c: AppContext) {
  const t0 = await today(c);
  const t = await totals(c, t0);
  const { results } = await c.env.DB.prepare(
    'SELECT id, name, kind FROM fin_categories WHERE user_id = ? AND archived = 0 ORDER BY kind, lower(name)',
  ).bind(c.get('userId')).all<{ id: string; name: string; kind: Kind }>();
  return { balance: fromCents(t.income - t.expense), projected: fromCents(t.projected), income: fromCents(t.income),
    expense: fromCents(t.expense), spentToday: fromCents(t.today), categories: results };
}

const keyResponse = (k: KeyRow) => ({ id: k.id, name: k.name, createdAt: k.created_at, lastUsedAt: k.last_used_at });

/** Só metadados: a chave em si não existe no servidor. */
export async function exportShortcutKeys(db: D1Database, userId: string) {
  const { results } = await db.prepare(
    'SELECT id, name, created_at, last_used_at FROM fin_shortcut_keys WHERE user_id = ? ORDER BY created_at, rowid',
  ).bind(userId).all<KeyRow>();
  return results.map(keyResponse);
}

export function registerQuickRoutes(app: App) {
  app.get('/api/quick/overview', async (c) => json(await overview(await authenticate(c))));

  app.post('/api/quick/entries', async (c) => {
    const owner = await authenticate(c);
    return json(await addEntry(owner, readEntry(await readJson(c, 4_000))), 201);
  });

  // /api/finance/* já exige sessão (registrado em finance.ts).
  app.get('/api/finance/shortcut-keys', requireAuth,
    async (c) => json(await exportShortcutKeys(c.env.DB, c.get('userId'))));

  app.post('/api/finance/shortcut-keys', requireAuth, async (c) => {
    const v = Validator.of(await readJson(c));
    const name = v.text('name', { required: 'Dê um nome à chave.', max: 60, maxMsg: 'Máximo de 60 caracteres.' });
    v.done();
    const key = `cg_${newToken()}`;
    const id = newId();
    // O limite vai no próprio INSERT, para não passar dele com pedidos simultâneos.
    const r = await c.env.DB.prepare(
      `INSERT INTO fin_shortcut_keys (id, user_id, name, key_hash, created_at)
       SELECT ?1, ?2, ?3, ?4, ?5 WHERE (SELECT COUNT(*) FROM fin_shortcut_keys WHERE user_id = ?2) < ?6`,
    ).bind(id, c.get('userId'), name!.trim(), await sha256Hex(key), nowIso(), MAX_KEYS).run();
    if (r.meta.changes === 0) {
      throw ApiError.conflict('TOO_MANY_KEYS', `Limite de ${MAX_KEYS} chaves. Revogue uma antes.`);
    }
    return json({ id, name: name!.trim(), key }, 201);
  });

  app.delete('/api/finance/shortcut-keys/:id', requireAuth, async (c) => {
    const r = await c.env.DB.prepare('DELETE FROM fin_shortcut_keys WHERE id = ? AND user_id = ?')
      .bind(pathId(c), c.get('userId')).run();
    if (r.meta.changes === 0) throw ApiError.notFound('KEY_NOT_FOUND', 'Chave não encontrada.');
    return noContent();
  });
}
