import { describe, expect, it } from 'vitest';
import { parseAmount, parseCsv, parseDate, splitLine } from '../src/lib/csv';
import { toCents } from '../src/lib/money';
import { addMonths, canonicalTimezone, isValidDate, sameDayIn, todayIn } from '../src/lib/dates';
import { hashPassword, verifyPassword } from '../src/lib/crypto';
import { payoff } from '../src/routes/finance';
import { markdownToTelegramHtml, toBase64 } from '../src/routes/telegram';
import { chooseModel } from '../src/routes/system';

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

import { matches, nextDate } from '../src/routes/tasks';
import { progress } from '../src/routes/goals';
import { argOf, commandOf, digestDue, weekOf } from '../src/routes/telegram';

describe('tarefas: recorrência e visões', () => {
  it('calcula a próxima ocorrência', () => {
    expect(nextDate('DAILY', '2026-12-31')).toBe('2027-01-01');
    expect(nextDate('WEEKLY', '2026-12-28')).toBe('2027-01-04');
    expect(nextDate('MONTHLY', '2027-01-31')).toBe('2027-02-28');
    expect(nextDate('MONTHLY', '2026-12-15')).toBe('2027-01-15');
    expect(nextDate('WEEKDAYS', '2026-12-11')).toBe('2026-12-14'); // sexta → segunda
    expect(nextDate('WEEKDAYS', '2026-12-12')).toBe('2026-12-14'); // sábado → segunda
  });

  it('planejada no futuro com prazo hoje fica em TODAY, não em UPCOMING', () => {
    const t = { planned_date: '2026-12-20', due_date: '2026-12-11' } as any;
    expect(matches(t, 'TODAY', '2026-12-11')).toBe(true);
    expect(matches(t, 'UPCOMING', '2026-12-11')).toBe(false);
  });
});

describe('metas: progresso', () => {
  it('usa a métrica com arredondamento meio para cima e limita a 0–100', () => {
    expect(progress({ metric_start: 0, metric_current: 196600, metric_target: 786400 }, []).progress).toBe(25);
    expect(progress({ metric_start: 10000, metric_current: 5000, metric_target: 20000 }, []).progress).toBe(0);
    expect(progress({ metric_start: null, metric_current: 300, metric_target: 200 }, []).progress).toBe(100);
    expect(progress({ metric_start: 100, metric_current: 100, metric_target: 100 }, []).progress).toBe(100);
    expect(progress({ metric_start: null, metric_current: 1, metric_target: 200 }, []).progress).toBe(1); // 0,5% → 1
  });
  it('sem métrica usa as etapas; sem nada, null', () => {
    const none = { metric_start: null, metric_current: null, metric_target: null };
    expect(progress(none, [{ done_at: 'x' }, { done_at: null }, { done_at: null }])).toEqual({ progress: 33,
      source: 'MILESTONES' });
    expect(progress(none, [])).toEqual({ progress: null, source: 'NONE' });
  });
});

describe('telegram: comandos e agenda', () => {
  it('separa comando e argumento', () => {
    expect(commandOf('/Hoje@MeuBot')).toBe('/hoje');
    expect(commandOf('oi')).toBe('');
    expect(argOf('/nova  pagar   luz ')).toBe('pagar   luz');
    expect(argOf('/nova')).toBe('');
  });
  it('semana de segunda a domingo', () => {
    expect(weekOf('2026-12-11')).toEqual({ from: '2026-12-07', to: '2026-12-13' });
    expect(weekOf('2026-12-13')).toEqual({ from: '2026-12-07', to: '2026-12-13' });
    expect(weekOf('2026-12-14')).toEqual({ from: '2026-12-14', to: '2026-12-20' });
  });
  it('resumo só dentro da janela de 3 horas e uma vez por dia', () => {
    const link = { last_digest_on: null, daily_hour: 7 };
    expect(digestDue(link, '2026-12-11', 6)).toBe(false);
    expect(digestDue(link, '2026-12-11', 7)).toBe(true);
    expect(digestDue(link, '2026-12-11', 9)).toBe(true);
    expect(digestDue(link, '2026-12-11', 10)).toBe(false);
    expect(digestDue({ ...link, last_digest_on: '2026-12-11' }, '2026-12-11', 7)).toBe(false);
  });
});

import { splitLong } from '../src/routes/telegram';

describe('telegram: mensagens longas', () => {
  it('divide em até 4000 caracteres, de preferência na quebra de linha', () => {
    const text = `${'a'.repeat(3000)}\n${'b'.repeat(3000)}`;
    expect(splitLong(text).map((p) => p.length)).toEqual([3000, 3000]);
    expect(splitLong('x'.repeat(9000)).map((p) => p.length)).toEqual([4000, 4000, 1000]);
    expect(splitLong('  ')).toEqual(['(sem resposta)']);
  });
});

describe('telegram: formatação das respostas da IA', () => {
  it('converte o Markdown simples em HTML do Telegram e escapa o resto', () => {
    expect(markdownToTelegramHtml('## Plano\n**Foco** em *uma* coisa: `a<b`\n* item 1\n- item 2'))
      .toBe('<b>Plano</b>\n<b>Foco</b> em <i>uma</i> coisa: <code>a&lt;b</code>\n• item 1\n• item 2');
    expect(markdownToTelegramHtml('```\nx < 1 && **y**\n```')).toBe('<pre>x &lt; 1 &amp;&amp; **y**</pre>');
    expect(markdownToTelegramHtml('2 * 3 * 4 = 24')).toBe('2 * 3 * 4 = 24');
  });
  it('codifica bytes em base64 em blocos', () => {
    const big = new Uint8Array(100_000).map((_, i) => i % 256);
    expect(toBase64(big)).toBe(Buffer.from(big).toString('base64'));
  });
});

describe('escolha automática de modelo da Groq', () => {
  const m = (...ids: string[]) => ids.map((id, i) => ({ id, context_window: 1000 * (i + 1) }));
  it('prefere o configurado, depois a lista de preferência, depois o de chat com mais contexto', () => {
    expect(chooseModel('text', 'x/meu', m('x/meu', 'openai/gpt-oss-20b'), [])).toBe('x/meu');
    expect(chooseModel('text', 'x/meu', m('x/meu', 'openai/gpt-oss-20b'), ['x/meu'])).toBe('openai/gpt-oss-20b');
    expect(chooseModel('text', 'a', m('whisper-large-v3', 'novo/pequeno', 'novo/grande', 'llama-guard-9'), ['a']))
      .toBe('novo/grande');
    expect(chooseModel('vision', 'a', m('novo/grande', 'meta-llama/llama-5-scout'), ['a'])).toBe('meta-llama/llama-5-scout');
    expect(chooseModel('vision', 'a', m('novo/grande'), ['a'])).toBeNull();
  });
});
