/**
 * Datas de calendário como strings ISO (YYYY-MM-DD), sem fuso: o "dia" é sempre o do fuso do perfil.
 * Aritmética feita em UTC para não sofrer com horário de verão.
 */

export type IsoDate = string;

export function todayIn(timezone: string, now: Date = new Date()): IsoDate {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  } catch {
    return new Intl.DateTimeFormat('en-CA').format(now);
  }
}

function toUtc(iso: IsoDate): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function fromUtc(date: Date): IsoDate {
  return date.toISOString().slice(0, 10);
}

export function addDays(iso: IsoDate, days: number): IsoDate {
  const d = toUtc(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return fromUtc(d);
}

export function addMonths(iso: IsoDate, months: number): IsoDate {
  const d = toUtc(iso);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return fromUtc(d);
}

/** 1 = segunda … 7 = domingo (ISO-8601). */
export function isoWeekday(iso: IsoDate): number {
  const w = toUtc(iso).getUTCDay();
  return w === 0 ? 7 : w;
}

export function startOfWeek(iso: IsoDate): IsoDate {
  return addDays(iso, 1 - isoWeekday(iso));
}

export function startOfMonth(iso: IsoDate): IsoDate {
  return iso.slice(0, 8) + '01';
}

export function endOfMonth(iso: IsoDate): IsoDate {
  return addDays(addMonths(startOfMonth(iso), 1), -1);
}

export function daysBetween(from: IsoDate, to: IsoDate): IsoDate[] {
  const result: IsoDate[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) result.push(d);
  return result;
}

const fmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('pt-BR', { ...opts, timeZone: 'UTC' });

export function formatDay(iso: IsoDate, style: 'short' | 'long' | 'weekday' | 'month' = 'short'): string {
  const d = toUtc(iso);
  switch (style) {
    case 'long':
      return capitalize(fmt({ weekday: 'long', day: 'numeric', month: 'long' }).format(d));
    case 'weekday':
      return fmt({ weekday: 'short' }).format(d).replace('.', '');
    case 'month':
      return capitalize(fmt({ month: 'long', year: 'numeric' }).format(d));
    default:
      return fmt({ day: '2-digit', month: 'short' }).format(d).replace('.', '');
  }
}

/** 31/12/2027 */
export function formatDate(iso: IsoDate): string {
  return fmt({ day: '2-digit', month: '2-digit', year: 'numeric' }).format(toUtc(iso));
}

/** "Hoje", "Amanhã", "Ontem" ou a data curta. */
export function relativeDay(iso: IsoDate, today: IsoDate): string {
  if (iso === today) return 'Hoje';
  if (iso === addDays(today, 1)) return 'Amanhã';
  if (iso === addDays(today, -1)) return 'Ontem';
  return formatDay(iso);
}

export function hhmm(time: string | null | undefined): string {
  return time ? time.slice(0, 5) : '';
}

export function formatMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, '0')}`;
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export const WEEKDAYS = [
  { value: 'MONDAY', short: 'Seg', initial: 'S' },
  { value: 'TUESDAY', short: 'Ter', initial: 'T' },
  { value: 'WEDNESDAY', short: 'Qua', initial: 'Q' },
  { value: 'THURSDAY', short: 'Qui', initial: 'Q' },
  { value: 'FRIDAY', short: 'Sex', initial: 'S' },
  { value: 'SATURDAY', short: 'Sáb', initial: 'S' },
  { value: 'SUNDAY', short: 'Dom', initial: 'D' },
] as const;

export type Weekday = (typeof WEEKDAYS)[number]['value'];

export function weekdayOf(iso: IsoDate): Weekday {
  return WEEKDAYS[isoWeekday(iso) - 1].value;
}
