/**
 * Lê extratos CSV de bancos/cartões. Detecta separador (; , tab), cabeçalho, colunas de data, descrição e valor,
 * formatos de data (dd/MM/aaaa, aaaa-MM-dd, dd/MM/aa, dd-MM-aaaa, dd.MM.aaaa) e de número (1.234,56 ou 1234.56,
 * com R$ e parênteses). Não acessa banco nem rede: só transforma texto em linhas. Valores em centavos.
 */
import { isValidDate } from './dates';

export const MAX_ROWS = 2000;

export interface Mapping {
  dateColumn: number;
  descriptionColumn: number;
  amountColumn: number;
}

export interface CsvRow {
  line: number;
  date: string | null;
  description: string | null;
  amount: number | null;
  error: string | null;
}

export interface CsvResult {
  delimiter: string;
  headers: string[];
  mapping: Mapping;
  rows: CsvRow[];
  truncated: boolean;
}

/** Erro de leitura do arquivo (vira 400 CSV_UNREADABLE). */
export class CsvError extends Error {}

export function parseCsv(content: string, requested: Mapping): CsvResult {
  const text = content.startsWith('﻿') ? content.slice(1) : content;
  const lines = text.split(/\r\n|\r|\n/).filter((l) => l.trim() !== '');
  if (lines.length === 0) throw new CsvError('O arquivo está vazio.');
  const delimiter = detectDelimiter(lines[0]);
  const headers = splitLine(lines[0], delimiter);
  const mapping = resolve(headers, requested);
  const rows: CsvRow[] = [];
  let truncated = false;
  for (let i = 1; i < lines.length; i++) {
    if (rows.length >= MAX_ROWS) {
      truncated = true;
      break;
    }
    rows.push(row(i + 1, splitLine(lines[i], delimiter), mapping));
  }
  return { delimiter, headers, mapping, rows, truncated };
}

function row(line: number, cells: string[], m: Mapping): CsvRow {
  const needed = Math.max(m.dateColumn, m.descriptionColumn, m.amountColumn);
  if (cells.length <= needed) {
    return { line, date: null, description: null, amount: null, error: 'Linha com colunas faltando.' };
  }
  const date = parseDate(cells[m.dateColumn]);
  const amount = parseAmount(cells[m.amountColumn]);
  let description = cells[m.descriptionColumn].trim();
  if (date === null) {
    return { line, date: null, description, amount, error: `Data não reconhecida: ${cells[m.dateColumn]}` };
  }
  if (amount === null) {
    return { line, date, description, amount: null, error: `Valor não reconhecido: ${cells[m.amountColumn]}` };
  }
  if (amount === 0) return { line, date, description, amount, error: 'Valor zero.' };
  if (description === '') description = '(sem descrição)';
  if (description.length > 160) description = description.slice(0, 160);
  return { line, date, description, amount, error: null };
}

export function detectDelimiter(header: string): string {
  let best = ',';
  let bestCount = -1;
  for (const c of [';', ',', '\t']) {
    const count = header.split(c).length - 1;
    if (count > bestCount) {
      best = c;
      bestCount = count;
    }
  }
  return best;
}

/** Divide uma linha respeitando aspas duplas ("a;b" e "" como aspas escapadas). */
export function splitLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (quoted && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        quoted = !quoted;
      }
    } else if (c === delimiter && !quoted) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += c;
    }
  }
  out.push(cur.trim());
  return out;
}

function resolve(headers: string[], requested: Mapping): Mapping {
  const date = requested.dateColumn >= 0 ? requested.dateColumn : find(headers, ['data', 'date', 'dt']);
  const amount = requested.amountColumn >= 0 ? requested.amountColumn
    : find(headers, ['valor', 'amount', 'value', 'quantia', 'montante']);
  const description = requested.descriptionColumn >= 0 ? requested.descriptionColumn
    : find(headers, ['descricao', 'description', 'historico', 'title', 'titulo', 'lancamento', 'memo',
      'estabelecimento', 'identificador']);
  if (date < 0 || amount < 0 || description < 0) {
    throw new CsvError('Não encontrei as colunas de data, descrição e valor no cabeçalho. Escolha-as manualmente.');
  }
  for (const c of [date, amount, description]) {
    if (c >= headers.length) throw new CsvError(`Coluna inexistente no arquivo: ${c + 1}.`);
  }
  return { dateColumn: date, descriptionColumn: description, amountColumn: amount };
}

/** Primeiro cabeçalho que contém um dos nomes, na ordem de preferência dos nomes. */
function find(headers: string[], names: string[]): number {
  for (const name of names) {
    for (let i = 0; i < headers.length; i++) {
      const h = normalize(headers[i]);
      // "saldo" nunca é o valor do lançamento
      if (h.includes(name) && !h.includes('saldo')) return i;
    }
  }
  return -1;
}

function normalize(s: string): string {
  return s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

export function parseDate(raw: string): string | null {
  let s = raw.trim();
  if (s.length > 10 && s[4] === '-') s = s.slice(0, 10); // 2026-12-01T10:00:00
  let m: RegExpExecArray | null;
  let iso: string | null = null;
  if ((m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s))) iso = `${m[3]}-${m[2]}-${m[1]}`;
  else if ((m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s))) iso = `${m[1]}-${m[2]}-${m[3]}`;
  else if ((m = /^(\d{2})\/(\d{2})\/(\d{2})$/.exec(s))) iso = `20${m[3]}-${m[2]}-${m[1]}`;
  else if ((m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(s))) iso = `${m[3]}-${m[2]}-${m[1]}`;
  else if ((m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(s))) iso = `${m[3]}-${m[2]}-${m[1]}`;
  return iso && isValidDate(iso) ? iso : null;
}

/** Valor em centavos (negativo para saída), ou null se não reconhecido. Arredonda meio para cima. */
export function parseAmount(raw: string): number | null {
  let s = raw.replace(/R\$/g, '').replace(/[  ]/g, '').trim();
  let negative = false;
  if (s.startsWith('(') && s.endsWith(')')) {
    negative = true;
    s = s.slice(1, -1);
  }
  if (s.endsWith('-')) {
    negative = true;
    s = s.slice(0, -1);
  }
  if (s.startsWith('-')) {
    negative = !negative;
    s = s.slice(1);
  } else if (s.startsWith('+')) {
    s = s.slice(1);
  }
  if (s === '' || !/^[0-9.,]+$/.test(s)) return null;
  const comma = s.lastIndexOf(',');
  const dot = s.lastIndexOf('.');
  if (comma > dot) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (dot > comma && comma >= 0) {
    s = s.replace(/,/g, '');
  } else if (dot >= 0 && s.indexOf('.') !== dot) {
    s = s.replace(/\./g, ''); // 1.234.567 sem decimais
  }
  const m = /^(\d*)(?:\.(\d*))?$/.exec(s);
  if (!m || (m[1] === '' && (m[2] ?? '') === '')) return null;
  const int = m[1] === '' ? 0 : Number(m[1]);
  const frac = m[2] ?? '';
  let cents = int * 100 + Number(frac.slice(0, 2).padEnd(2, '0'));
  if (frac.length > 2 && Number(frac[2]) >= 5) cents += 1;
  if (!Number.isSafeInteger(cents)) return null;
  return negative ? -cents : cents;
}
