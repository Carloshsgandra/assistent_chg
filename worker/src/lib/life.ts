import type { AppContext } from './http';
import { ApiError } from './http';
import { addDays, isValidDate, todayIn } from './dates';
import type { Validator } from './validation';

/** Funções comuns dos módulos de vida (agenda, hábitos, saúde, estudos, carreira...). */

export const WEEKDAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'] as const;
export type Weekday = (typeof WEEKDAYS)[number];

/** Dia da semana de uma data AAAA-MM-DD (segunda = MONDAY). */
export function weekdayOf(date: string): Weekday {
  const js = new Date(`${date}T00:00:00Z`).getUTCDay(); // 0 = domingo
  return WEEKDAYS[(js + 6) % 7];
}

const bit = (d: Weekday) => 1 << WEEKDAYS.indexOf(d);
export const toMask = (days: Iterable<Weekday>) => [...days].reduce((m, d) => m | bit(d), 0);
export const fromMask = (mask: number): Weekday[] => WEEKDAYS.filter((d) => (mask & bit(d)) !== 0);
export const maskHas = (mask: number, date: string) => (mask & bit(weekdayOf(date))) !== 0;

/** Lista de dias da semana do corpo; null se ausente. Erro de campo se algum valor for inválido. */
export function readWeekdays(v: Validator, field: string, notEmpty?: string): Weekday[] | null {
  const raw = v.raw(field);
  if (raw === null || raw === undefined) {
    if (notEmpty) v.fail(field, notEmpty);
    return null;
  }
  if (!Array.isArray(raw) || raw.some((d) => !WEEKDAYS.includes(d))) {
    v.fail(field, 'Valor inválido.');
    return null;
  }
  if (notEmpty && raw.length === 0) {
    v.fail(field, notEmpty);
    return null;
  }
  return [...new Set(raw as Weekday[])];
}

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d)(?:\.\d{1,9})?)?$/;

/** Horário HH:mm ou HH:mm:ss, guardado como HH:MM:SS (compara como texto). */
export function readTime(v: Validator, field: string): string | null {
  const raw = v.raw(field);
  if (raw === null || raw === undefined || raw === '') return null;
  const m = typeof raw === 'string' ? TIME_RE.exec(raw) : null;
  if (!m) {
    v.fail(field, 'Horário inválido.');
    return null;
  }
  return `${m[1]}:${m[2]}:${m[3] ?? '00'}`;
}

export const minutesOf = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/** Parâmetro de data opcional da URL. */
export function queryDate(c: AppContext, name: string): string | null {
  const d = c.req.query(name);
  if (d === undefined || d === '') return null;
  if (!isValidDate(d)) throw ApiError.badRequest('INVALID_PARAMETER', `Parâmetro inválido: ${name}.`);
  return d;
}

/** Data na rota (/checks/:date). */
export function pathDate(c: AppContext, name = 'date'): string {
  const d = c.req.param(name) ?? '';
  if (!isValidDate(d)) throw ApiError.badRequest('INVALID_PARAMETER', `Parâmetro inválido: ${name}.`);
  return d;
}

export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/** Intervalo fechado validado, como o DateRange da versão Java. */
export function dateRange(from: string | null, to: string | null, maxDays: number): { from: string; to: string } {
  if (from === null || to === null) throw ApiError.badRequest('INVALID_RANGE', 'Informe as datas inicial e final.');
  if (to < from) throw ApiError.badRequest('INVALID_RANGE', 'A data final deve ser igual ou posterior à inicial.');
  if (daysBetween(from, to) >= maxDays) throw ApiError.badRequest('INVALID_RANGE', `Intervalo máximo de ${maxDays} dias.`);
  return { from, to };
}

export function* eachDay(from: string, to: string): Generator<string> {
  for (let d = from; d <= to; d = addDays(d, 1)) yield d;
}

/** Fuso do usuário (para "hoje" e para converter instantes em datas locais). */
export async function userZone(db: D1Database, userId: string): Promise<string> {
  return (await db.prepare('SELECT timezone FROM users WHERE id = ?').bind(userId).first<{ timezone: string }>())
    ?.timezone ?? 'America/Sao_Paulo';
}

export async function userToday(db: D1Database, userId: string): Promise<string> {
  return todayIn(await userZone(db, userId));
}

/** Data local de um instante ISO no fuso dado. */
export const localDate = (iso: string, tz: string) => todayIn(tz, new Date(iso));

/** Segunda-feira da semana da data. */
export const mondayOf = (date: string) => addDays(date, -WEEKDAYS.indexOf(weekdayOf(date)));

/** Texto opcional: espaços das pontas removidos; vazio vira null. */
export const opt = (s: string | null) => (s === null || s.trim() === '' ? null : s.trim());

/** Número decimal (até 2 casas) em centésimos; null se ausente. Mensagem de erro do campo se inválido. */
export function hundredths(v: Validator, field: string, opts: { required?: string; msg: string; min?: number;
  max?: number; minExclusive?: boolean; digitsMsg?: string }): number | null {
  const raw = v.raw(field);
  if (raw === null || raw === undefined || raw === '') {
    if (opts.required) v.fail(field, opts.required);
    return null;
  }
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number(raw) : NaN;
  if (!Number.isFinite(n)) {
    v.fail(field, opts.digitsMsg ?? 'Valor inválido.');
    return null;
  }
  const h = Math.round(n * 100);
  if (Math.abs(h - n * 100) > 1e-6) {
    v.fail(field, opts.digitsMsg ?? 'Valor inválido.');
    return null;
  }
  if ((opts.min !== undefined && (opts.minExclusive ? h <= opts.min : h < opts.min))
    || (opts.max !== undefined && h > opts.max)) {
    v.fail(field, opts.msg);
    return null;
  }
  return h;
}

export const fromHundredths = (h: number | null) => (h === null ? null : h / 100);
