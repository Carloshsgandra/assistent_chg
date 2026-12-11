import { describe, expect, it } from 'vitest';

import { addMonthsYm, money, monthLabel, monthShort } from './money';

describe('money', () => {
  it('formata reais em pt-BR', () => {
    expect(money(1234.5).replace(/\s/g, ' ')).toBe('R$ 1.234,50');
    expect(money(null)).toBe('—');
  });

  it('navega entre meses atravessando o ano', () => {
    expect(addMonthsYm('2026-12', 1)).toBe('2027-01');
    expect(addMonthsYm('2027-01', -1)).toBe('2026-12');
    expect(addMonthsYm('2027-03', -14)).toBe('2026-01');
  });

  it('rótulos de mês', () => {
    expect(monthLabel('2027-03')).toBe('Março de 2027');
    expect(monthShort('2027-03')).toBe('mar');
  });
});
