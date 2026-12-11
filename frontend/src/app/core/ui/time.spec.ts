import { firstName, greeting, longDate } from './time';

describe('time', () => {
  // 2026-12-11 12:30 UTC = 09:30 em São Paulo (UTC-3) e 21:30 em Tóquio (UTC+9)
  const instant = new Date('2026-12-11T12:30:00Z');

  it('cumprimenta conforme o fuso do usuário', () => {
    expect(greeting('America/Sao_Paulo', instant)).toBe('Bom dia');
    expect(greeting('Asia/Tokyo', instant)).toBe('Boa noite');
    expect(greeting('Europe/London', instant)).toBe('Boa tarde');
  });

  it('formata a data longa em pt-BR com inicial maiúscula', () => {
    expect(longDate('America/Sao_Paulo', instant)).toMatch(/^Sexta-feira, 11 de dezembro de 2026$/);
  });

  it('extrai o primeiro nome', () => {
    expect(firstName('  Carlos Henrique ')).toBe('Carlos');
  });
});
