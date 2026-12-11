import { describe, expect, it } from 'vitest';
import { parseAmount, parseCsv, parseDate, splitLine } from '../src/lib/csv';
import { toCents } from '../src/lib/money';
import { addMonths, canonicalTimezone, isValidDate, sameDayIn, todayIn } from '../src/lib/dates';
import { hashPassword, verifyPassword } from '../src/lib/crypto';
import { payoff } from '../src/routes/finance';

describe('dinheiro', () => {
  it('converte reais para centavos sem erro de ponto flutuante', () => {
    expect(toCents(1234.56)).toBe(123456);
    expect(toCents('0.1')).toBe(10);
    expect(toCents(1500)).toBe(150000);
    expect(toCents(0.001)).toBeNull();
    expect(toCents('1e3')).toBeNull();
    expect(toCents(1234567890123)).toBeNull(); // 13 dígitos
  });
});

describe('datas', () => {
  it('valida e calcula meses', () => {
    expect(isValidDate('2028-02-29')).toBe(true);
    expect(isValidDate('2027-02-29')).toBe(false);
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2027-01', -1)).toBe('2026-12');
    expect(sameDayIn('2027-01-31', '2027-02')).toBe('2027-02-28');
    expect(canonicalTimezone('America/Sao_Paulo')).toBe('America/Sao_Paulo');
    expect(canonicalTimezone('Lua/Base')).toBeNull();
    // 02:00 UTC do dia 12 ainda é dia 11 em São Paulo.
    expect(todayIn('America/Sao_Paulo', new Date('2026-12-12T02:00:00Z'))).toBe('2026-12-11');
  });
});

describe('CSV', () => {
  it('lê formatos de número brasileiros e internacionais', () => {
    expect(parseAmount('R$ 1.234,56')).toBe(123456);
    expect(parseAmount('-12,5')).toBe(-1250);
    expect(parseAmount('(10.00)')).toBe(-1000);
    expect(parseAmount('1,234.5')).toBe(123450);
    expect(parseAmount('1.234.567')).toBe(123456700);
    expect(parseAmount('9,999')).toBe(1000); // arredonda meio para cima
    expect(parseAmount('abc')).toBeNull();
  });
  it('lê datas e aspas', () => {
    expect(parseDate('01/02/2026')).toBe('2026-02-01');
    expect(parseDate('2026-02-01T10:00:00')).toBe('2026-02-01');
    expect(parseDate('01/02/26')).toBe('2026-02-01');
    expect(parseDate('31/02/2026')).toBeNull();
    expect(splitLine('"a;b";"diz ""oi""";c', ';')).toEqual(['a;b', 'diz "oi"', 'c']);
  });
  it('detecta colunas e ignora a de saldo', () => {
    const r = parseCsv('﻿date,title,amount\n2026-01-05,Uber,23.9\n', { dateColumn: -1, descriptionColumn: -1,
      amountColumn: -1 });
    expect(r.mapping).toEqual({ dateColumn: 0, descriptionColumn: 1, amountColumn: 2 });
    expect(r.rows[0]).toMatchObject({ date: '2026-01-05', description: 'Uber', amount: 2390, error: null });
  });
});

describe('dívidas', () => {
  it('simula a quitação', () => {
    expect(payoff(0, null, null)).toEqual({ months: 0, never: false });
    expect(payoff(100000, null, null)).toEqual({ months: null, never: false });
    expect(payoff(100000, 2500, 10000)).toEqual({ months: 12, never: false });
    expect(payoff(100000, 15000, 10000)).toEqual({ months: null, never: true });
  });
});

describe('senha', () => {
  it('confere o hash PBKDF2', async () => {
    const h = await hashPassword('senha-de-teste-123');
    expect(h).toMatch(/^pbkdf2-sha256\$100000\$/);
    expect(await verifyPassword('senha-de-teste-123', h)).toBe(true);
    expect(await verifyPassword('outra', h)).toBe(false);
  });
});
