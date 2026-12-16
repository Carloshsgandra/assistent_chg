import { Hono } from 'hono';
import type { Env } from '../lib/http';
import { ApiError, isUuid, json, newId, noContent, nowIso, pathId, readJson, type AppContext } from '../lib/http';
import { addDays, addMonths, firstDay, isValidMonth, lastDay, monthOf, monthsBetween, sameDayIn, todayIn }
  from '../lib/dates';
import { fromCents } from '../lib/money';
import { clean, Validator } from '../lib/validation';
import { CsvError, MAX_ROWS, parseCsv } from '../lib/csv';
import { currentUser, requireAuth } from './auth';

type App = Hono<{ Bindings: Env; Variables: { userId: string } }>;
type Kind = 'INCOME' | 'EXPENSE';
const KINDS = ['INCOME', 'EXPENSE'] as const;
const SAVINGS_KINDS = ['EMERGENCY', 'GOAL', 'PURCHASE'] as const;
const MONEY = 'Valor inválido (até 12 dígitos e 2 casas).';
const HISTORY_MONTHS = 6;
const UPCOMING_DAYS = 7;
const MAX_PAYOFF_MONTHS = 600;
const IMPORT_NOTE = 'Importado de extrato CSV.';

/** Conjunto inicial opcional, criado só quando o usuário pede (não há dados financeiros fictícios). */
const DEFAULT_EXPENSES = ['Moradia', 'Alimentação', 'Transporte', 'Saúde', 'Educação', 'Lazer', 'Assinaturas',
  'Compras', 'Contas da casa', 'Outros'];
const DEFAULT_INCOMES = ['Salário', 'Renda extra', 'Outros'];

interface CategoryRow { id: string; name: string; kind: Kind; archived: number }
export interface TxRow {
  id: string; kind: Kind; description: string; amount_cents: number; due_date: string; paid_cents: number | null;
  paid_date: string | null; category_id: string | null; fixed: number; debt_id: string | null;
  source_id: string | null; notes: string | null; installment_group?: string | null;
}
interface DebtRow {
  id: string; creditor: string; description: string | null; original_cents: number; balance_cents: number;
  monthly_rate_milli: number | null; minimum_payment_cents: number | null; due_day: number | null;
}
interface SavingsRow {
  id: string; name: string; kind: string; target_cents: number | null; target_date: string | null;
  goal_id: string | null; archived: number; notes: string | null;
}
interface MoveRow { id: string; savings_id: string; day: string; amount_cents: number; note: string | null }

// ---------- leitura comum ----------

async function today(c: AppContext): Promise<string> {
  return todayIn((await currentUser(c)).timezone);
}

async function categoriesOf(c: AppContext): Promise<CategoryRow[]> {
  const { results } = await c.env.DB.prepare(
    'SELECT id, name, kind, archived FROM fin_categories WHERE user_id = ? ORDER BY kind, lower(name)',
  ).bind(c.get('userId')).all<CategoryRow>();
  return results;
}

async function categoryMap(c: AppContext): Promise<Map<string, CategoryRow>> {
  return new Map((await categoriesOf(c)).map((x) => [x.id, x]));
}

function categoryResponse(x: CategoryRow) {
  return { id: x.id, name: x.name, kind: x.kind, archived: x.archived === 1 };
}

function txResponse(t: TxRow, cats: Map<string, CategoryRow>, todayDate: string) {
  const paid = t.paid_date !== null;
  const status = paid ? 'PAID' : t.due_date < todayDate ? 'OVERDUE' : 'PENDING';
  const cat = t.category_id ? cats.get(t.category_id) : undefined;
  return {
    id: t.id, kind: t.kind, description: t.description, amount: fromCents(t.amount_cents), dueDate: t.due_date,
    paidAmount: fromCents(t.paid_cents), paidDate: t.paid_date, status, categoryId: t.category_id,
    categoryName: cat?.name ?? null, fixed: t.fixed === 1, debtId: t.debt_id, notes: t.notes,
    installmentGroup: t.installment_group ?? null,
  };
}

export async function txBetween(c: AppContext, from: string, to: string): Promise<TxRow[]> {
  const { results } = await c.env.DB.prepare(
    'SELECT * FROM fin_transactions WHERE user_id = ? AND due_date BETWEEN ? AND ? ORDER BY due_date, created_at, rowid',
  ).bind(c.get('userId'), from, to).all<TxRow>();
  return results;
}

async function requireTx(c: AppContext, id: string): Promise<TxRow> {
  const t = await c.env.DB.prepare('SELECT * FROM fin_transactions WHERE id = ? AND user_id = ?')
    .bind(id, c.get('userId')).first<TxRow>();
  if (!t) throw ApiError.notFound('TRANSACTION_NOT_FOUND', 'Lançamento não encontrado.');
  return t;
}

async function txOut(c: AppContext, id: string) {
  return txResponse(await requireTx(c, id), await categoryMap(c), await today(c));
}

function effective(t: TxRow): number {
  return t.paid_date !== null ? t.paid_cents! : t.amount_cents;
}

// ---------- categorias ----------

function readCategory(v: Validator) {
  const name = v.text('name', { required: 'Informe o nome.', max: 60, maxMsg: 'Máximo de 60 caracteres.' });
  const kind = v.oneOf('kind', KINDS, 'Escolha receita ou despesa.');
  const archived = v.bool('archived');
  v.done();
  return { name: name!.trim(), kind: kind!, archived };
}

async function categoryExists(c: AppContext, kind: Kind, name: string, exceptId?: string): Promise<boolean> {
  const row = await c.env.DB.prepare(
    'SELECT 1 FROM fin_categories WHERE user_id = ? AND kind = ? AND lower(name) = lower(?) AND id <> ?',
  ).bind(c.get('userId'), kind, name, exceptId ?? '').first();
  return row !== null;
}

async function requireCategory(c: AppContext, id: string): Promise<CategoryRow> {
  const x = await c.env.DB.prepare('SELECT id, name, kind, archived FROM fin_categories WHERE id = ? AND user_id = ?')
    .bind(id, c.get('userId')).first<CategoryRow>();
  if (!x) throw ApiError.notFound('CATEGORY_NOT_FOUND', 'Categoria não encontrada.');
  return x;
}

/** Garante que a categoria existe, é do usuário e combina com o tipo do lançamento. */
async function requireCompatible(c: AppContext, categoryId: string | null, kind: Kind) {
  if (!categoryId) return;
  const x = await c.env.DB.prepare('SELECT kind FROM fin_categories WHERE id = ? AND user_id = ?')
    .bind(categoryId, c.get('userId')).first<{ kind: Kind }>();
  if (!x) throw ApiError.badRequest('CATEGORY_NOT_FOUND', 'Categoria não encontrada.');
  if (x.kind !== kind) throw ApiError.badRequest('CATEGORY_KIND', 'A categoria não é do mesmo tipo do lançamento.');
}

const duplicateCategory = () => ApiError.conflict('CATEGORY_EXISTS', 'Já existe uma categoria com esse nome.');

// ---------- lançamentos ----------

interface TxInput {
  kind: Kind; description: string; amount: number; dueDate: string; categoryId: string | null; fixed: boolean;
  notes: string | null; paidAmount: number | null; paidDate: string | null;
}

function readTransaction(v: Validator): TxInput {
  const kind = v.oneOf('kind', KINDS, 'Escolha receita ou despesa.');
  const description = v.text('description', { required: 'Descreva o lançamento.', max: 160,
    maxMsg: 'Máximo de 160 caracteres.' });
  const amount = v.money('amount', { required: 'Informe o valor.', min: 1, digitsMsg: MONEY });
  const dueDate = v.date('dueDate', 'Informe a data.');
  const categoryId = v.uuid('categoryId');
  const fixed = v.bool('fixed');
  const notes = v.text('notes', { max: 2000, maxMsg: 'Máximo de 2000 caracteres.' });
  const paidAmount = v.money('paidAmount', { min: 1, digitsMsg: MONEY });
  const paidDate = v.date('paidDate');
  v.done();
  return { kind: kind!, description: description!.trim(), amount: amount!, dueDate: dueDate!, categoryId, fixed,
    notes: clean(notes), paidAmount, paidDate };
}

const MAX_BULK = 200;
const BULK_ACTIONS = ['PAY', 'UNPAY', 'DELETE', 'CATEGORIZE'] as const;

/** transaction.amount é o total da compra, dividido em count parcelas mensais. */
function readInstallments(raw: unknown): { tx: TxInput; count: number } {
  const v = Validator.of(raw);
  const count = v.int('count', { required: 'Informe as parcelas.', min: 2, max: 60, msg: 'De 2 a 60 parcelas.' });
  const inner = v.raw('transaction');
  if (inner === null || typeof inner !== 'object') v.fail('transaction', 'Informe o lançamento.');
  v.done();
  return { tx: readTransaction(Validator.of(inner)), count: count! };
}

async function createInstallments(c: AppContext, r: TxInput, count: number) {
  const part = Math.floor(r.amount / count);
  if (part === 0) {
    throw ApiError.badRequest('INSTALLMENT_TOO_SMALL', 'O valor é pequeno demais para essa quantidade.');
  }
  const group = newId();
  const rows = Array.from({ length: count }, (_, i) => {
    const suffix = ` (${i + 1}/${count})`;
    return {
      id: newId(),
      description: r.description.slice(0, 160 - suffix.length) + suffix,
      // Os centavos que sobram da divisão vão para a primeira parcela.
      amount: i === 0 ? r.amount - part * (count - 1) : part,
      due: sameDayIn(r.dueDate, addMonths(monthOf(r.dueDate), i)),
      paid: i === 0 && r.paidDate !== null ? r.paidDate : null,
    };
  });
  const now = nowIso();
  // Uma única instrução: o plano gratuito limita as consultas por requisição.
  await c.env.DB.prepare(
    `INSERT INTO fin_transactions (id, user_id, kind, description, amount_cents, due_date, paid_cents, paid_date,
      category_id, fixed, notes, installment_group, created_at, updated_at)
     SELECT value ->> 'id', ?1, ?2, value ->> 'description', value ->> 'amount', value ->> 'due',
       CASE WHEN value ->> 'paid' IS NULL THEN NULL ELSE value ->> 'amount' END, value ->> 'paid',
       ?3, 0, ?4, ?5, ?6, ?6 FROM json_each(?7) ORDER BY key`,
  ).bind(c.get('userId'), r.kind, r.categoryId, r.notes, group, now, JSON.stringify(rows)).run();
  const { results } = await c.env.DB.prepare(
    'SELECT * FROM fin_transactions WHERE user_id = ? AND installment_group = ? ORDER BY due_date',
  ).bind(c.get('userId'), group).all<TxRow>();
  const cats = await categoryMap(c);
  const t0 = await today(c);
  return results.map((t) => txResponse(t, cats, t0));
}

/** Ação em vários lançamentos: tudo ou nada (uma instrução só). */
async function bulk(c: AppContext, raw: unknown) {
  const v = Validator.of(raw);
  const action = v.oneOf('action', BULK_ACTIONS, 'Escolha a ação.');
  const categoryId = v.uuid('categoryId');
  const list = v.raw('ids');
  if (!Array.isArray(list) || list.length === 0 || list.length > MAX_BULK
    || !list.every((x) => typeof x === 'string' && isUuid(x))) {
    v.fail('ids', 'Selecione de 1 a 200 lançamentos.');
  }
  v.done();
  const ids = [...new Set((list as string[]).map((x) => x.toLowerCase()))];
  const json_ = JSON.stringify(ids);
  const mine = 'user_id = ? AND id IN (SELECT value FROM json_each(?))';
  const { results: found } = await c.env.DB.prepare(`SELECT kind FROM fin_transactions WHERE ${mine}`)
    .bind(c.get('userId'), json_).all<{ kind: Kind }>();
  if (found.length !== ids.length) throw ApiError.notFound('TRANSACTION_NOT_FOUND', 'Lançamento não encontrado.');
  if (action === 'CATEGORIZE') {
    for (const kind of new Set(found.map((t) => t.kind))) await requireCompatible(c, categoryId, kind);
  }
  const now = nowIso();
  const where = [c.get('userId'), json_] as const;
  const stmt = action === 'DELETE'
    ? c.env.DB.prepare(`DELETE FROM fin_transactions WHERE ${mine}`).bind(...where)
    : action === 'PAY'
      ? c.env.DB.prepare(`UPDATE fin_transactions SET paid_cents = amount_cents, paid_date = ?, updated_at = ?
          WHERE paid_date IS NULL AND ${mine}`).bind(await today(c), now, ...where)
      : action === 'UNPAY'
        ? c.env.DB.prepare(`UPDATE fin_transactions SET paid_cents = NULL, paid_date = NULL, updated_at = ?
            WHERE paid_date IS NOT NULL AND ${mine}`).bind(now, ...where)
        : c.env.DB.prepare(`UPDATE fin_transactions SET category_id = ?, updated_at = ? WHERE ${mine}`)
          .bind(categoryId, now, ...where);
  return { affected: (await stmt.run()).meta.changes };
}

async function validateTx(c: AppContext, r: TxInput) {
  await requireCompatible(c, r.categoryId, r.kind);
  if (r.paidAmount !== null && r.paidDate === null) {
    throw ApiError.badRequest('PAID_DATE_REQUIRED', 'Informe a data do pagamento.');
  }
  if (r.paidDate !== null && r.paidDate > await today(c)) {
    throw ApiError.badRequest('FUTURE_DATE', 'O pagamento não pode ter data futura.');
  }
}

function paidFields(r: TxInput): [number | null, string | null] {
  return r.paidDate !== null ? [r.paidAmount ?? r.amount, r.paidDate] : [null, null];
}

async function insertTx(c: AppContext, r: TxInput, extra: { debtId?: string; sourceId?: string } = {}):
  Promise<string> {
  const id = newId();
  const now = nowIso();
  const [paidCents, paidDate] = paidFields(r);
  await c.env.DB.prepare(
    `INSERT INTO fin_transactions (id, user_id, kind, description, amount_cents, due_date, paid_cents, paid_date,
      category_id, fixed, debt_id, source_id, notes, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).bind(id, c.get('userId'), r.kind, r.description, r.amount, r.dueDate, paidCents, paidDate, r.categoryId,
    r.fixed ? 1 : 0, extra.debtId ?? null, extra.sourceId ?? null, r.notes, now, now).run();
  return id;
}

function copyTarget(t: TxRow, month: string): { date: string; source: string } {
  return { date: sameDayIn(t.due_date, month), source: t.source_id ?? t.id };
}

async function copyExists(c: AppContext, source: string, date: string): Promise<boolean> {
  return (await c.env.DB.prepare(
    'SELECT 1 FROM fin_transactions WHERE user_id = ? AND source_id = ? AND due_date = ?',
  ).bind(c.get('userId'), source, date).first()) !== null;
}

async function fixedOf(c: AppContext, month: string): Promise<TxRow[]> {
  const { results } = await c.env.DB.prepare(
    'SELECT * FROM fin_transactions WHERE user_id = ? AND fixed = 1 AND due_date BETWEEN ? AND ? ORDER BY due_date, created_at, rowid',
  ).bind(c.get('userId'), firstDay(month), lastDay(month)).all<TxRow>();
  return results;
}

async function hasFixedToCopy(c: AppContext, month: string): Promise<boolean> {
  for (const t of await fixedOf(c, addMonths(month, -1))) {
    const { date, source } = copyTarget(t, month);
    if (!(await copyExists(c, source, date))) return true;
  }
  return false;
}

function monthParam(c: AppContext, name: string): string {
  const m = c.req.param(name) ?? '';
  if (!isValidMonth(m)) throw ApiError.badRequest('INVALID_PARAMETER', `Parâmetro inválido: ${name}.`);
  return m;
}

function monthQuery(c: AppContext): string | null {
  const m = c.req.query('month');
  if (m === undefined || m === '') return null;
  if (!isValidMonth(m)) throw ApiError.badRequest('INVALID_PARAMETER', 'Parâmetro inválido: month.');
  return m;
}

async function listTx(c: AppContext, month: string | null, kind: string | null, categoryId: string | null,
  status: string | null) {
  const t0 = await today(c);
  const m = month ?? monthOf(t0);
  const cats = await categoryMap(c);
  return (await txBetween(c, firstDay(m), lastDay(m)))
    .filter((t) => !kind || t.kind === kind)
    .filter((t) => !categoryId || t.category_id === categoryId)
    .filter((t) => !status || (status === 'PAID') === (t.paid_date !== null))
    .map((t) => txResponse(t, cats, t0));
}

// ---------- limites ----------

async function budgetOf(c: AppContext, month: string) {
  const { results } = await c.env.DB.prepare(
    'SELECT category_id, limit_cents FROM fin_budgets WHERE user_id = ? AND month = ?',
  ).bind(c.get('userId'), firstDay(month)).all<{ category_id: string; limit_cents: number }>();
  return results;
}

async function budgetOut(c: AppContext, month: string) {
  return (await budgetOf(c, month)).map((b) => ({ categoryId: b.category_id, amount: fromCents(b.limit_cents) }));
}

// ---------- dívidas ----------

/** Simula mês a mês: saldo cresce pelos juros e cai pelo pagamento. Sem taxa, juros zero. */
export function payoff(balanceCents: number, rateMilli: number | null, paymentCents: number | null):
  { months: number | null; never: boolean } {
  if (balanceCents === 0) return { months: 0, never: false };
  if (paymentCents === null) return { months: null, never: false };
  const rate = rateMilli === null ? 0 : rateMilli / 100_000;
  let b = balanceCents;
  if (b * rate >= paymentCents) return { months: null, never: true };
  for (let m = 1; m <= MAX_PAYOFF_MONTHS; m++) {
    b = b + b * rate - paymentCents;
    if (b <= 0) return { months: m, never: false };
  }
  return { months: null, never: false };
}

function readDebt(v: Validator) {
  const creditor = v.text('creditor', { required: 'Informe o credor.', max: 120, maxMsg: 'Máximo de 120 caracteres.' });
  const description = v.text('description', { max: 2000, maxMsg: 'Máximo de 2000 caracteres.' });
  const original = v.money('originalAmount', { required: 'Informe o valor original.', min: 1, digitsMsg: MONEY });
  const balance = v.money('balance', { min: 0, minMsg: 'O saldo não pode ser negativo.', digitsMsg: MONEY });
  const rateRaw = v.raw('monthlyInterestRate');
  let rate: number | null = null;
  if (rateRaw !== null && rateRaw !== undefined) {
    const m = typeof rateRaw === 'number' || typeof rateRaw === 'string'
      ? /^(\d{1,3})(?:\.(\d{1,3}))?$/.exec(String(rateRaw).trim()) : null;
    if (!m) v.fail('monthlyInterestRate', 'Taxa inválida.');
    else {
      rate = Number(m[1]) * 1000 + Number((m[2] ?? '').padEnd(3, '0'));
      if (rate > 100_000) v.fail('monthlyInterestRate', 'Taxa inválida.');
    }
  }
  const minimum = v.money('minimumPayment', { min: 1, digitsMsg: MONEY });
  const dueDay = v.int('dueDay', { min: 1, max: 31, msg: 'Dia de 1 a 31.' });
  v.done();
  if (balance !== null && balance > original! && balance > original! * 100) {
    // Permitido: juros podem fazer o saldo passar do original. Só bloqueia valores absurdos.
    throw ApiError.badRequest('INVALID_BALANCE', 'Saldo incompatível com o valor original.');
  }
  return { creditor: creditor!.trim(), description: clean(description), original: original!,
    balance: balance ?? original!, rate, minimum, dueDay };
}

async function requireDebt(c: AppContext, id: string): Promise<DebtRow> {
  const d = await c.env.DB.prepare('SELECT * FROM fin_debts WHERE id = ? AND user_id = ?')
    .bind(id, c.get('userId')).first<DebtRow>();
  if (!d) throw ApiError.notFound('DEBT_NOT_FOUND', 'Dívida não encontrada.');
  return d;
}

async function debtResponse(c: AppContext, d: DebtRow, cats: Map<string, CategoryRow>, t0: string) {
  const { results } = await c.env.DB.prepare(
    'SELECT * FROM fin_transactions WHERE user_id = ? AND debt_id = ? ORDER BY due_date DESC, created_at DESC, rowid DESC',
  ).bind(c.get('userId'), d.id).all<TxRow>();
  const paid = Math.max(0, d.original_cents - d.balance_cents);
  const percent = Math.min(100, Math.floor((paid * 100) / d.original_cents));
  const p = payoff(d.balance_cents, d.monthly_rate_milli, d.minimum_payment_cents);
  return {
    id: d.id, creditor: d.creditor, description: d.description, originalAmount: fromCents(d.original_cents),
    balance: fromCents(d.balance_cents),
    monthlyInterestRate: d.monthly_rate_milli === null ? null : d.monthly_rate_milli / 1000,
    minimumPayment: fromCents(d.minimum_payment_cents), dueDay: d.due_day, paidPercent: percent,
    monthsToPayOff: p.months, neverPaysOff: p.never, payments: results.map((t) => txResponse(t, cats, t0)),
  };
}

async function debtsOut(c: AppContext) {
  const { results } = await c.env.DB.prepare(
    'SELECT * FROM fin_debts WHERE user_id = ? ORDER BY created_at, rowid',
  ).bind(c.get('userId')).all<DebtRow>();
  const cats = await categoryMap(c);
  const t0 = await today(c);
  return Promise.all(results.map((d) => debtResponse(c, d, cats, t0)));
}

async function debtOut(c: AppContext, id: string) {
  return debtResponse(c, await requireDebt(c, id), await categoryMap(c), await today(c));
}

// ---------- caixinhas ----------

function readSavings(v: Validator) {
  const name = v.text('name', { required: 'Dê um nome à caixinha.', max: 80, maxMsg: 'Máximo de 80 caracteres.' });
  const kind = v.oneOf('kind', SAVINGS_KINDS, 'Escolha o tipo.');
  const target = v.money('targetAmount', { min: 1, minMsg: 'A meta deve ser positiva.', digitsMsg: MONEY });
  const targetDate = v.date('targetDate');
  const goalId = v.uuid('goalId');
  const archived = v.bool('archived');
  const notes = v.text('notes', { max: 2000, maxMsg: 'Máximo de 2000 caracteres.' });
  v.done();
  return { name: name!.trim(), kind: kind!, target, targetDate, goalId, archived, notes: clean(notes) };
}

async function requireGoalIfAny(c: AppContext, goalId: string | null) {
  if (!goalId) return;
  const g = await c.env.DB.prepare('SELECT 1 FROM goals WHERE id = ? AND user_id = ?')
    .bind(goalId, c.get('userId')).first();
  if (!g) throw ApiError.badRequest('GOAL_NOT_FOUND', 'Objetivo vinculado não encontrado.');
}

async function requireSavings(c: AppContext, id: string): Promise<SavingsRow> {
  const s = await c.env.DB.prepare('SELECT * FROM fin_savings WHERE id = ? AND user_id = ?')
    .bind(id, c.get('userId')).first<SavingsRow>();
  if (!s) throw ApiError.notFound('SAVINGS_NOT_FOUND', 'Caixinha não encontrada.');
  return s;
}

async function movesOf(c: AppContext, ids: string[]): Promise<MoveRow[]> {
  if (ids.length === 0) return [];
  const { results } = await c.env.DB.prepare(
    `SELECT * FROM fin_savings_moves WHERE savings_id IN (${ids.map(() => '?').join(',')})
     ORDER BY day DESC, created_at DESC, rowid DESC`,
  ).bind(...ids).all<MoveRow>();
  return results;
}

export function savingsResponse(s: SavingsRow, moves: MoveRow[], t0: string) {
  const balance = moves.reduce((a, m) => a + m.amount_cents, 0);
  const target = s.target_cents;
  let progress: number | null = null;
  let remaining: number | null = null;
  let monthsLeft: number | null = null;
  let suggested: number | null = null;
  if (target !== null) {
    progress = Math.min(100, Math.max(0, Math.trunc((balance * 100) / target)));
    remaining = Math.max(0, target - balance);
    if (s.target_date !== null) {
      monthsLeft = Math.max(0, monthsBetween(monthOf(t0), monthOf(s.target_date)) + 1);
      if (monthsLeft > 0 && remaining > 0) suggested = Math.ceil(remaining / monthsLeft);
    }
  }
  return {
    id: s.id, name: s.name, kind: s.kind, targetAmount: fromCents(target), targetDate: s.target_date,
    goalId: s.goal_id, archived: s.archived === 1, notes: s.notes, balance: fromCents(balance), progress,
    remaining: fromCents(remaining), monthsLeft, suggestedMonthly: fromCents(suggested),
    moves: moves.map((m) => ({ id: m.id, date: m.day, amount: fromCents(m.amount_cents), note: m.note })),
  };
}

async function savingsList(c: AppContext) {
  const { results } = await c.env.DB.prepare(
    'SELECT * FROM fin_savings WHERE user_id = ? ORDER BY created_at, rowid',
  ).bind(c.get('userId')).all<SavingsRow>();
  const moves = await movesOf(c, results.map((s) => s.id));
  const t0 = await today(c);
  return results.map((s) => savingsResponse(s, moves.filter((m) => m.savings_id === s.id), t0));
}

async function savingsOut(c: AppContext, id: string) {
  const s = await requireSavings(c, id);
  return savingsResponse(s, await movesOf(c, [id]), await today(c));
}

// ---------- resumo ----------

function totals(list: TxRow[], kind: Kind) {
  const of = list.filter((t) => t.kind === kind);
  const realized = of.filter((t) => t.paid_date !== null).reduce((a, t) => a + t.paid_cents!, 0);
  const pending = of.filter((t) => t.paid_date === null).reduce((a, t) => a + t.amount_cents, 0);
  return { total: realized + pending, realized, pending };
}

const centsTotals = (x: { total: number; realized: number; pending: number }) =>
  ({ total: fromCents(x.total), realized: fromCents(x.realized), pending: fromCents(x.pending) });

function sum(list: TxRow[]): number {
  return list.reduce((a, t) => a + effective(t), 0);
}

/** Arredondamento HALF_UP de a*100/b (b > 0). */
function percentHalfUp(a: number, b: number): number {
  const x = (a * 100) / b;
  return x >= 0 ? Math.floor(x + 0.5) : -Math.floor(-x + 0.5);
}

export async function summary(c: AppContext, requested: string | null) {
  const t0 = await today(c);
  const month = requested ?? monthOf(t0);
  const first = addMonths(month, -(HISTORY_MONTHS - 1));
  const all = await txBetween(c, firstDay(first), lastDay(month));
  const current = all.filter((t) => monthOf(t.due_date) === month);
  const cats = await categoryMap(c);
  const income = totals(current, 'INCOME');
  const expense = totals(current, 'EXPENSE');
  const expenses = current.filter((t) => t.kind === 'EXPENSE');
  const history: { month: string; income: number; expense: number }[] = [];
  for (let m = first; m <= month; m = addMonths(m, 1)) {
    const of = all.filter((t) => monthOf(t.due_date) === m);
    history.push({ month: m, income: totals(of, 'INCOME').total, expense: totals(of, 'EXPENSE').total });
  }
  const previous = history.length > 1 ? history[history.length - 2].expense : 0;
  const change = previous === 0 ? null : percentHalfUp(expense.total - previous, previous);
  const { results: pending } = await c.env.DB.prepare(
    'SELECT * FROM fin_transactions WHERE user_id = ? AND paid_date IS NULL AND due_date <= ? ORDER BY due_date, created_at, rowid',
  ).bind(c.get('userId'), addDays(t0, UPCOMING_DAYS)).all<TxRow>();
  const pendingExpenses = pending.filter((t) => t.kind === 'EXPENSE');
  const limits = new Map((await budgetOf(c, month)).map((b) => [b.category_id, b.limit_cents]));
  const byCategory: { categoryId: string | null; name: string; total: number; realized: number;
    limit: number | null; percent: number | null; over: boolean }[] = [];
  const spend = (id: string | null, name: string, list: TxRow[], limit: number | null) => {
    const total = sum(list);
    byCategory.push({ categoryId: id, name, total, realized: sum(list.filter((t) => t.paid_date !== null)), limit,
      percent: limit === null ? null : percentHalfUp(total, limit), over: limit !== null && total > limit });
  };
  for (const cat of cats.values()) {
    if (cat.kind !== 'EXPENSE') continue;
    const of = expenses.filter((t) => t.category_id === cat.id);
    const limit = limits.get(cat.id) ?? null;
    if (of.length === 0 && limit === null) continue;
    spend(cat.id, cat.name, of, limit);
  }
  const uncategorized = expenses.filter((t) => !t.category_id || !cats.has(t.category_id));
  if (uncategorized.length > 0) spend(null, 'Sem categoria', uncategorized, null);
  byCategory.sort((a, b) => b.total - a.total);
  const savings = await savingsList(c);
  const debts = await c.env.DB.prepare('SELECT COALESCE(SUM(balance_cents), 0) AS s FROM fin_debts WHERE user_id = ?')
    .bind(c.get('userId')).first<{ s: number }>();
  return {
    month,
    income: centsTotals(income),
    expense: centsTotals(expense),
    balanceRealized: fromCents(income.realized - expense.realized),
    balanceProjected: fromCents(income.total - expense.total),
    fixedExpenses: fromCents(sum(expenses.filter((t) => t.fixed === 1))),
    variableExpenses: fromCents(sum(expenses.filter((t) => t.fixed !== 1))),
    byCategory: byCategory.map((x) => ({ ...x, total: fromCents(x.total), realized: fromCents(x.realized),
      limit: fromCents(x.limit) })),
    history: history.map((h) => ({ month: h.month, income: fromCents(h.income), expense: fromCents(h.expense) })),
    expenseChangePercent: change,
    upcoming: pendingExpenses.slice(0, 20).map((t) => txResponse(t, cats, t0)),
    overdueCount: pendingExpenses.filter((t) => t.due_date < t0).length,
    savingsBalance: savings.filter((s) => !s.archived).reduce((a, s) => a + Math.round(s.balance * 100), 0) / 100,
    debtBalance: fromCents(debts?.s ?? 0),
    hasFixedToCopy: await hasFixedToCopy(c, month),
  };
}

// ---------- importação CSV ----------

function importKey(kind: string, date: string, cents: number, description: string): string {
  return `${kind}|${date}|${cents}|${description.trim().toLowerCase()}`;
}

async function existingKeys(c: AppContext, from: string, to: string): Promise<Set<string>> {
  const { results } = await c.env.DB.prepare(
    'SELECT kind, paid_date, paid_cents, amount_cents, description FROM fin_transactions WHERE user_id = ? AND paid_date BETWEEN ? AND ?',
  ).bind(c.get('userId'), from, to).all<{ kind: string; paid_date: string; paid_cents: number | null;
    amount_cents: number; description: string }>();
  return new Set(results.map((t) => importKey(t.kind, t.paid_date, t.paid_cents ?? t.amount_cents, t.description)));
}

// ---------- rotas ----------

export function registerFinanceRoutes(app: App) {
  app.use('/api/finance/*', requireAuth);

  app.get('/api/finance/summary', async (c) => json(await summary(c, monthQuery(c))));

  app.get('/api/finance/categories', async (c) => json((await categoriesOf(c)).map(categoryResponse)));

  app.post('/api/finance/categories', async (c) => {
    const r = readCategory(Validator.of(await readJson(c)));
    if (await categoryExists(c, r.kind, r.name)) throw duplicateCategory();
    const id = newId();
    const now = nowIso();
    await c.env.DB.prepare(
      'INSERT INTO fin_categories (id, user_id, name, kind, archived, created_at, updated_at) VALUES (?,?,?,?,?,?,?)',
    ).bind(id, c.get('userId'), r.name, r.kind, r.archived ? 1 : 0, now, now).run();
    return json(categoryResponse({ id, name: r.name, kind: r.kind, archived: r.archived ? 1 : 0 }), 201);
  });

  app.post('/api/finance/categories/defaults', async (c) => {
    if ((await categoriesOf(c)).length > 0) throw ApiError.conflict('CATEGORIES_EXIST', 'Você já tem categorias.');
    const now = nowIso();
    const stmt = c.env.DB.prepare(
      'INSERT INTO fin_categories (id, user_id, name, kind, archived, created_at, updated_at) VALUES (?,?,?,?,0,?,?)',
    );
    await c.env.DB.batch([
      ...DEFAULT_EXPENSES.map((n) => stmt.bind(newId(), c.get('userId'), n, 'EXPENSE', now, now)),
      ...DEFAULT_INCOMES.map((n) => stmt.bind(newId(), c.get('userId'), n, 'INCOME', now, now)),
    ]);
    return json((await categoriesOf(c)).map(categoryResponse), 201);
  });

  app.put('/api/finance/categories/:id', async (c) => {
    const id = pathId(c);
    const r = readCategory(Validator.of(await readJson(c)));
    await requireCategory(c, id);
    if (await categoryExists(c, r.kind, r.name, id)) throw duplicateCategory();
    await c.env.DB.prepare('UPDATE fin_categories SET name = ?, kind = ?, archived = ?, updated_at = ? WHERE id = ?')
      .bind(r.name, r.kind, r.archived ? 1 : 0, nowIso(), id).run();
    return json(categoryResponse({ id, name: r.name, kind: r.kind, archived: r.archived ? 1 : 0 }));
  });

  /** Lançamentos da categoria ficam sem categoria; limites dela são removidos. */
  app.delete('/api/finance/categories/:id', async (c) => {
    const id = pathId(c);
    await requireCategory(c, id);
    await c.env.DB.prepare('DELETE FROM fin_categories WHERE id = ?').bind(id).run();
    return noContent();
  });

  app.get('/api/finance/transactions', async (c) => {
    const kind = c.req.query('kind') || null;
    const status = c.req.query('status') || null;
    const categoryId = c.req.query('categoryId') || null;
    if (kind && !KINDS.includes(kind as Kind)) throw ApiError.badRequest('INVALID_PARAMETER', 'Parâmetro inválido: kind.');
    if (status && status !== 'PAID' && status !== 'PENDING') {
      throw ApiError.badRequest('INVALID_PARAMETER', 'Parâmetro inválido: status.');
    }
    return json(await listTx(c, monthQuery(c), kind, categoryId?.toLowerCase() ?? null, status));
  });

  app.post('/api/finance/transactions', async (c) => {
    const r = readTransaction(Validator.of(await readJson(c)));
    await validateTx(c, r);
    return json(await txOut(c, await insertTx(c, r)), 201);
  });

  app.post('/api/finance/transactions/installments', async (c) => {
    const { tx, count } = readInstallments(await readJson(c));
    await validateTx(c, tx);
    return json(await createInstallments(c, tx, count), 201);
  });

  app.post('/api/finance/transactions/bulk', async (c) => json(await bulk(c, await readJson(c))));

  app.put('/api/finance/transactions/:id', async (c) => {
    const id = pathId(c);
    const r = readTransaction(Validator.of(await readJson(c)));
    await validateTx(c, r);
    await requireTx(c, id);
    const [paidCents, paidDate] = paidFields(r);
    await c.env.DB.prepare(
      `UPDATE fin_transactions SET kind = ?, description = ?, amount_cents = ?, due_date = ?, category_id = ?,
        fixed = ?, notes = ?, paid_cents = ?, paid_date = ?, updated_at = ? WHERE id = ?`,
    ).bind(r.kind, r.description, r.amount, r.dueDate, r.categoryId, r.fixed ? 1 : 0, r.notes, paidCents, paidDate,
      nowIso(), id).run();
    return json(await txOut(c, id));
  });

  app.delete('/api/finance/transactions/:id', async (c) => {
    const id = pathId(c);
    const t = await requireTx(c, id);
    if (c.req.query('following') === 'true' && t.installment_group) {
      await c.env.DB.prepare(
        'DELETE FROM fin_transactions WHERE user_id = ? AND installment_group = ? AND due_date >= ?',
      ).bind(c.get('userId'), t.installment_group, t.due_date).run();
    } else {
      await c.env.DB.prepare('DELETE FROM fin_transactions WHERE id = ?').bind(id).run();
    }
    return noContent();
  });

  app.post('/api/finance/transactions/:id/pay', async (c) => {
    const id = pathId(c);
    const v = Validator.optional(await readJson(c));
    const amount = v.money('amount', { min: 1, digitsMsg: MONEY });
    const date = v.date('date');
    v.done();
    const t = await requireTx(c, id);
    const t0 = await today(c);
    const day = date ?? t0;
    if (day > t0) throw ApiError.badRequest('FUTURE_DATE', 'O pagamento não pode ter data futura.');
    await c.env.DB.prepare('UPDATE fin_transactions SET paid_cents = ?, paid_date = ?, updated_at = ? WHERE id = ?')
      .bind(amount ?? t.amount_cents, day, nowIso(), id).run();
    return json(await txOut(c, id));
  });

  app.post('/api/finance/transactions/:id/unpay', async (c) => {
    const id = pathId(c);
    await requireTx(c, id);
    await c.env.DB.prepare('UPDATE fin_transactions SET paid_cents = NULL, paid_date = NULL, updated_at = ? WHERE id = ?')
      .bind(nowIso(), id).run();
    return json(await txOut(c, id));
  });

  /** Copia os fixos do mês anterior como pendentes (mesmo dia, ajustado ao fim do mês). Idempotente. */
  app.post('/api/finance/months/:month/copy-fixed', async (c) => {
    const month = monthParam(c, 'month');
    let created = 0;
    for (const t of await fixedOf(c, addMonths(month, -1))) {
      const { date, source } = copyTarget(t, month);
      if (await copyExists(c, source, date)) continue;
      await insertTx(c, { kind: t.kind, description: t.description, amount: t.amount_cents, dueDate: date,
        categoryId: t.category_id, fixed: true, notes: t.notes, paidAmount: null, paidDate: null }, { sourceId: source });
      created++;
    }
    if (created === 0) {
      throw ApiError.conflict('NOTHING_TO_COPY', 'Não há lançamentos fixos novos para copiar do mês anterior.');
    }
    return json(await listTx(c, month, null, null, null));
  });

  app.get('/api/finance/budgets/:month', async (c) => json(await budgetOut(c, monthParam(c, 'month'))));

  /** Substitui todos os limites do mês. Só categorias de despesa do próprio usuário. */
  app.put('/api/finance/budgets/:month', async (c) => {
    const month = monthParam(c, 'month');
    const v = Validator.of(await readJson(c));
    const limits = v.list('limits', { required: 'must not be null', max: 100, maxMsg: 'Máximo de 100 limites.' }, (i) => {
      const categoryId = i.uuid('categoryId', 'Informe a categoria.');
      const amount = i.money('amount', { required: 'Informe o limite.', min: 1, minMsg: 'O limite deve ser positivo.',
        digitsMsg: MONEY });
      return { categoryId: categoryId!, amount: amount! };
    });
    v.done();
    const seen = new Set<string>();
    for (const l of limits) {
      if (seen.has(l.categoryId)) {
        throw ApiError.badRequest('DUPLICATE_CATEGORY', 'Cada categoria pode ter só um limite.');
      }
      seen.add(l.categoryId);
      const cat = await requireCategory(c, l.categoryId);
      if (cat.kind !== 'EXPENSE') throw ApiError.badRequest('CATEGORY_KIND', 'Limites valem só para categorias de despesa.');
    }
    const insert = c.env.DB.prepare('INSERT INTO fin_budgets (user_id, category_id, month, limit_cents) VALUES (?,?,?,?)');
    await c.env.DB.batch([
      c.env.DB.prepare('DELETE FROM fin_budgets WHERE user_id = ? AND month = ?').bind(c.get('userId'), firstDay(month)),
      ...limits.map((l) => insert.bind(c.get('userId'), l.categoryId, firstDay(month), l.amount)),
    ]);
    return json(await budgetOut(c, month));
  });

  /** Copia os limites do mês anterior (quando o mês atual ainda não tem nenhum). */
  app.post('/api/finance/budgets/:month/copy-previous', async (c) => {
    const month = monthParam(c, 'month');
    if ((await budgetOf(c, month)).length > 0) {
      throw ApiError.conflict('BUDGET_EXISTS', 'Este mês já tem limites definidos.');
    }
    const previous = await budgetOf(c, addMonths(month, -1));
    if (previous.length === 0) throw ApiError.conflict('NOTHING_TO_COPY', 'O mês anterior não tem limites.');
    const insert = c.env.DB.prepare('INSERT INTO fin_budgets (user_id, category_id, month, limit_cents) VALUES (?,?,?,?)');
    await c.env.DB.batch(previous.map((b) => insert.bind(c.get('userId'), b.category_id, firstDay(month), b.limit_cents)));
    return json(await budgetOut(c, month));
  });

  app.get('/api/finance/debts', async (c) => json(await debtsOut(c)));

  app.post('/api/finance/debts', async (c) => {
    const r = readDebt(Validator.of(await readJson(c)));
    const id = newId();
    const now = nowIso();
    await c.env.DB.prepare(
      `INSERT INTO fin_debts (id, user_id, creditor, description, original_cents, balance_cents, monthly_rate_milli,
        minimum_payment_cents, due_day, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    ).bind(id, c.get('userId'), r.creditor, r.description, r.original, r.balance, r.rate, r.minimum, r.dueDay, now, now)
      .run();
    return json(await debtOut(c, id), 201);
  });

  app.put('/api/finance/debts/:id', async (c) => {
    const id = pathId(c);
    const r = readDebt(Validator.of(await readJson(c)));
    await requireDebt(c, id);
    await c.env.DB.prepare(
      `UPDATE fin_debts SET creditor = ?, description = ?, original_cents = ?, balance_cents = ?, monthly_rate_milli = ?,
        minimum_payment_cents = ?, due_day = ?, updated_at = ? WHERE id = ?`,
    ).bind(r.creditor, r.description, r.original, r.balance, r.rate, r.minimum, r.dueDay, nowIso(), id).run();
    return json(await debtOut(c, id));
  });

  /** Os pagamentos já lançados continuam no histórico financeiro, sem vínculo. */
  app.delete('/api/finance/debts/:id', async (c) => {
    const id = pathId(c);
    await requireDebt(c, id);
    await c.env.DB.prepare('DELETE FROM fin_debts WHERE id = ?').bind(id).run();
    return noContent();
  });

  /** Registra um pagamento: cria a despesa paga correspondente e abate o saldo. */
  app.post('/api/finance/debts/:id/payments', async (c) => {
    const id = pathId(c);
    const v = Validator.of(await readJson(c));
    const amount = v.money('amount', { required: 'Informe o valor.', min: 1, digitsMsg: MONEY });
    const date = v.date('date');
    v.done();
    const d = await requireDebt(c, id);
    const t0 = await today(c);
    const day = date ?? t0;
    if (day > t0) throw ApiError.badRequest('FUTURE_DATE', 'O pagamento não pode ter data futura.');
    if (d.balance_cents === 0) throw ApiError.conflict('DEBT_PAID', 'Esta dívida já está quitada.');
    const now = nowIso();
    await c.env.DB.batch([
      c.env.DB.prepare(
        `INSERT INTO fin_transactions (id, user_id, kind, description, amount_cents, due_date, paid_cents, paid_date,
          fixed, debt_id, created_at, updated_at) VALUES (?,?,'EXPENSE',?,?,?,?,?,0,?,?,?)`,
      ).bind(newId(), c.get('userId'), `Pagamento: ${d.creditor}`, amount, day, amount, day, id, now, now),
      c.env.DB.prepare('UPDATE fin_debts SET balance_cents = MAX(0, balance_cents - ?), updated_at = ? WHERE id = ?')
        .bind(amount, now, id),
    ]);
    return json(await debtOut(c, id));
  });

  app.get('/api/finance/savings', async (c) => json(await savingsList(c)));

  app.post('/api/finance/savings', async (c) => {
    const r = readSavings(Validator.of(await readJson(c)));
    await requireGoalIfAny(c, r.goalId);
    const id = newId();
    const now = nowIso();
    await c.env.DB.prepare(
      `INSERT INTO fin_savings (id, user_id, name, kind, target_cents, target_date, goal_id, archived, notes,
        created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    ).bind(id, c.get('userId'), r.name, r.kind, r.target, r.targetDate, r.goalId, r.archived ? 1 : 0, r.notes, now, now)
      .run();
    return json(await savingsOut(c, id), 201);
  });

  app.put('/api/finance/savings/:id', async (c) => {
    const id = pathId(c);
    const r = readSavings(Validator.of(await readJson(c)));
    await requireGoalIfAny(c, r.goalId);
    await requireSavings(c, id);
    await c.env.DB.prepare(
      `UPDATE fin_savings SET name = ?, kind = ?, target_cents = ?, target_date = ?, goal_id = ?, archived = ?,
        notes = ?, updated_at = ? WHERE id = ?`,
    ).bind(r.name, r.kind, r.target, r.targetDate, r.goalId, r.archived ? 1 : 0, r.notes, nowIso(), id).run();
    return json(await savingsOut(c, id));
  });

  app.delete('/api/finance/savings/:id', async (c) => {
    const id = pathId(c);
    await requireSavings(c, id);
    await c.env.DB.prepare('DELETE FROM fin_savings WHERE id = ?').bind(id).run();
    return noContent();
  });

  /** Depósito (positivo) ou retirada (negativo); a retirada não pode deixar o saldo negativo. */
  app.post('/api/finance/savings/:id/moves', async (c) => {
    const id = pathId(c);
    const v = Validator.of(await readJson(c));
    const amount = v.money('amount', { required: 'Informe o valor.', digitsMsg: MONEY });
    const date = v.date('date');
    const note = v.text('note', { max: 200, maxMsg: 'Máximo de 200 caracteres.' });
    v.done();
    await requireSavings(c, id);
    if (amount === 0) throw ApiError.badRequest('ZERO_AMOUNT', 'Informe um valor diferente de zero.');
    const t0 = await today(c);
    const day = date ?? t0;
    if (day > t0) throw ApiError.badRequest('FUTURE_DATE', 'A movimentação não pode ter data futura.');
    const balance = (await movesOf(c, [id])).reduce((a, m) => a + m.amount_cents, 0);
    if (balance + amount! < 0) {
      throw ApiError.badRequest('INSUFFICIENT_BALANCE', 'A retirada é maior que o saldo da caixinha.');
    }
    await c.env.DB.prepare(
      'INSERT INTO fin_savings_moves (id, savings_id, day, amount_cents, note, created_at) VALUES (?,?,?,?,?,?)',
    ).bind(newId(), id, day, amount, clean(note), nowIso()).run();
    return json(await savingsOut(c, id));
  });

  app.delete('/api/finance/savings/:id/moves/:moveId', async (c) => {
    const id = pathId(c);
    const moveId = pathId(c, 'moveId');
    await requireSavings(c, id);
    const moves = await movesOf(c, [id]);
    const m = moves.find((x) => x.id === moveId);
    if (!m) throw ApiError.notFound('MOVE_NOT_FOUND', 'Movimentação não encontrada.');
    const balance = moves.reduce((a, x) => a + x.amount_cents, 0);
    if (balance - m.amount_cents < 0) {
      throw ApiError.conflict('INSUFFICIENT_BALANCE',
        'Excluir este depósito deixaria o saldo negativo. Exclua antes as retiradas.');
    }
    await c.env.DB.prepare('DELETE FROM fin_savings_moves WHERE id = ?').bind(moveId).run();
    return json(await savingsOut(c, id));
  });

  /** Só lê o arquivo e mostra como ficaria; nada é gravado. */
  app.post('/api/finance/import/preview', async (c) => {
    const v = Validator.of(await readJson(c));
    const content = v.text('content', { required: 'Envie o conteúdo do arquivo.', max: 1_000_000,
      maxMsg: 'Arquivo grande demais (máximo de 1 MB).' });
    const col = (f: string) => v.int(f, { min: 0, max: 50, msg: 'Coluna inválida.' }) ?? -1;
    const dateColumn = col('dateColumn');
    const descriptionColumn = col('descriptionColumn');
    const amountColumn = col('amountColumn');
    const positiveIsExpense = v.bool('positiveIsExpense');
    v.done();
    let parsed;
    try {
      parsed = parseCsv(content!, { dateColumn, descriptionColumn, amountColumn });
    } catch (e) {
      if (e instanceof CsvError) throw ApiError.badRequest('CSV_UNREADABLE', e.message);
      throw e;
    }
    const t0 = await today(c);
    const ok = parsed.rows.filter((r) => r.error === null);
    const dates = ok.map((r) => r.date!).sort();
    const existing = ok.length === 0 ? new Set<string>() : await existingKeys(c, dates[0], dates[dates.length - 1]);
    let valid = 0;
    let duplicates = 0;
    let invalid = 0;
    const rows = parsed.rows.map((r) => {
      let error = r.error;
      if (error === null && r.date! > t0) error = 'Data futura: lançamentos importados são pagamentos já feitos.';
      if (error !== null) {
        invalid++;
        return { line: r.line, date: r.date, description: r.description, amount: fromCents(r.amount), kind: null,
          duplicate: false, error };
      }
      const kind = (r.amount! < 0) !== positiveIsExpense ? 'EXPENSE' : 'INCOME';
      const amount = Math.abs(r.amount!);
      const dup = existing.has(importKey(kind, r.date!, amount, r.description!));
      if (dup) duplicates++;
      else valid++;
      return { line: r.line, date: r.date, description: r.description, amount: fromCents(amount), kind, duplicate: dup,
        error: null };
    });
    const m = parsed.mapping;
    return json({ headers: parsed.headers, dateColumn: m.dateColumn, descriptionColumn: m.descriptionColumn,
      amountColumn: m.amountColumn, rows, valid, duplicates, invalid, truncated: parsed.truncated });
  });

  app.post('/api/finance/import', async (c) => {
    const v = Validator.of(await readJson(c));
    const rows = v.list('rows', { required: 'Nada para importar.', notEmpty: 'Nada para importar.', max: MAX_ROWS }, (i) => {
      const date = i.date('date', 'Data obrigatória.');
      const description = i.text('description', { required: 'Descrição obrigatória.', max: 160 });
      const amount = i.money('amount', { required: 'must not be null', min: 1, minMsg: 'Valor deve ser positivo.' });
      const kind = i.oneOf('kind', KINDS, 'must not be null');
      return { date: date!, description: description!, amount: amount!, kind: kind! };
    });
    const expenseCategoryId = v.uuid('expenseCategoryId');
    const incomeCategoryId = v.uuid('incomeCategoryId');
    v.done();
    const t0 = await today(c);
    const dates = rows.map((r) => r.date).sort();
    if (dates[dates.length - 1] > t0) {
      throw ApiError.badRequest('FUTURE_DATE', 'Há linhas com data futura; remova-as antes de importar.');
    }
    await requireCompatible(c, expenseCategoryId, 'EXPENSE');
    await requireCompatible(c, incomeCategoryId, 'INCOME');
    const existing = await existingKeys(c, dates[0], dates[dates.length - 1]);
    let created = 0;
    let skipped = 0;
    const now = nowIso();
    const insert = c.env.DB.prepare(
      `INSERT INTO fin_transactions (id, user_id, kind, description, amount_cents, due_date, paid_cents, paid_date,
        category_id, fixed, notes, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,0,?,?,?)`,
    );
    const stmts: D1PreparedStatement[] = [];
    for (const r of rows) {
      const key = importKey(r.kind, r.date, r.amount, r.description);
      if (existing.has(key)) {
        skipped++;
        continue;
      }
      const category = r.kind === 'EXPENSE' ? expenseCategoryId : incomeCategoryId;
      stmts.push(insert.bind(newId(), c.get('userId'), r.kind, r.description.trim(), r.amount, r.date, r.amount, r.date,
        category, IMPORT_NOTE, now, now));
      created++;
    }
    if (stmts.length > 0) await c.env.DB.batch(stmts);
    return json({ created, skippedDuplicates: skipped });
  });
}

/** Dados financeiros para a exportação (LGPD). */
export async function exportFinance(c: AppContext) {
  const t0 = await today(c);
  const cats = await categoryMap(c);
  const { results: tx } = await c.env.DB.prepare(
    'SELECT * FROM fin_transactions WHERE user_id = ? ORDER BY due_date, created_at, rowid',
  ).bind(c.get('userId')).all<TxRow>();
  const { results: budgets } = await c.env.DB.prepare(
    'SELECT category_id, month, limit_cents FROM fin_budgets WHERE user_id = ? ORDER BY month',
  ).bind(c.get('userId')).all<{ category_id: string; month: string; limit_cents: number }>();
  return {
    categories: [...cats.values()].map(categoryResponse),
    transactions: tx.map((t) => txResponse(t, cats, t0)),
    budgets: budgets.map((b) => ({ categoryId: b.category_id, month: monthOf(b.month), amount: fromCents(b.limit_cents) })),
    debts: await debtsOut(c),
    savings: await savingsList(c),
  };
}
