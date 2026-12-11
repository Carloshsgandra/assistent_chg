import { describe, expect, it } from 'vitest';

import {
  addDays, addMonths, daysBetween, endOfMonth, formatMinutes, isoWeekday, relativeDay, startOfMonth, startOfWeek, todayIn,
  weekdayOf,
} from './dates';

describe('dates', () => {
  it('soma dias atravessando mês, ano e horário de verão', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
    expect(addDays('2026-11-01', 7)).toBe('2026-11-08');
  });

  it('soma meses sem estourar o fim do mês', () => {
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28');
    expect(addMonths('2027-03-15', -3)).toBe('2026-12-15');
  });

  it('semana começa na segunda', () => {
    expect(isoWeekday('2026-12-13')).toBe(7); // domingo
    expect(startOfWeek('2026-12-13')).toBe('2026-12-07');
    expect(startOfWeek('2026-12-07')).toBe('2026-12-07');
    expect(weekdayOf('2026-12-11')).toBe('FRIDAY');
  });

  it('limites do mês e intervalo inclusivo', () => {
    expect(startOfMonth('2027-02-17')).toBe('2027-02-01');
    expect(endOfMonth('2027-02-17')).toBe('2027-02-28');
    expect(daysBetween('2026-12-30', '2027-01-02')).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  });

  it('"hoje" respeita o fuso do perfil', () => {
    const instant = new Date('2026-12-11T02:00:00Z');
    expect(todayIn('America/Sao_Paulo', instant)).toBe('2026-12-10');
    expect(todayIn('Asia/Tokyo', instant)).toBe('2026-12-11');
  });

  it('rótulos relativos e duração', () => {
    expect(relativeDay('2026-12-11', '2026-12-11')).toBe('Hoje');
    expect(relativeDay('2026-12-12', '2026-12-11')).toBe('Amanhã');
    expect(relativeDay('2026-12-10', '2026-12-11')).toBe('Ontem');
    expect(formatMinutes(45)).toBe('45 min');
    expect(formatMinutes(120)).toBe('2h');
    expect(formatMinutes(95)).toBe('1h35');
  });
});
