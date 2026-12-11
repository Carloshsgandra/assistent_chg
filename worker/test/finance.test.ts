import { describe, expect, it } from 'vitest';
import { newUser, today } from './client';

const T = today();
const M = T.slice(0, 7);
const shiftMonth = (m: string, n: number) => {
  const [y, mm] = m.split('-').map(Number);
  const t = y * 12 + mm - 1 + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
};
const PREV = shiftMonth(M, -1);
const NEXT = shiftMonth(M, 1);

async function setup() {
  const c = await newUser();
  const cats = (await c.post('/api/finance/categories/defaults')).body as { id: string; name: string; kind: string }[];
  const cat = (name: string, kind = 'EXPENSE') => cats.find((x) => x.name === name && x.kind === kind)!.id;
  return { c, cat };
}

describe('finanças', () => {
  it('cria categorias padrão uma vez e recusa nome repetido', async () => {
    const { c } = await setup();
    expect((await c.post('/api/finance/categories/defaults')).status).toBe(409);
    const dup = await c.post('/api/finance/categories', { name: 'moradia', kind: 'EXPENSE' });
    expect(dup.status).toBe(409);
    expect(dup.body.code).toBe('CATEGORY_EXISTS');
    const ok = await c.post('/api/finance/categories', { name: ' Cartão de crédito ', kind: 'EXPENSE' });
    expect(ok.status).toBe(201);
    expect(ok.body).toMatchObject({ name: 'Cartão de crédito', kind: 'EXPENSE', archived: false });
  });

  it('lançamento: valida, guarda em centavos sem erro de arredondamento e calcula o status', async () => {
    const { c, cat } = await setup();
    const bad = await c.post('/api/finance/transactions', { kind: 'EXPENSE', description: '', amount: 0.001,
      dueDate: '2026-02-31' });
    expect(bad.status).toBe(400);
    expect(bad.body.errors).toMatchObject({ description: 'Descreva o lançamento.',
      amount: 'Valor inválido (até 12 dígitos e 2 casas).', dueDate: 'Data inválida.' });
    const wrongKind = await c.post('/api/finance/transactions', { kind: 'INCOME', description: 'x', amount: 1,
      dueDate: T, categoryId: cat('Moradia') });
    expect(wrongKind.body.code).toBe('CATEGORY_KIND');
    const t = await c.post('/api/finance/transactions', { kind: 'EXPENSE', description: ' Mercado ', amount: 0.1 + 0.2,
      dueDate: '2000-01-01', categoryId: cat('Alimentação'), notes: '  ' });
    // 0.1 + 0.2 em ponto flutuante tem mais de 2 casas: é recusado, não arredondado em silêncio.
    expect(t.status).toBe(400);
    const ok = await c.post('/api/finance/transactions', { kind: 'EXPENSE', description: ' Mercado ', amount: 1234.56,
      dueDate: '2000-01-01', categoryId: cat('Alimentação'), notes: '  ' });
    expect(ok.status).toBe(201);
    expect(ok.body).toMatchObject({ description: 'Mercado', amount: 1234.56, status: 'OVERDUE',
      categoryName: 'Alimentação', fixed: false });
    expect(ok.body).not.toHaveProperty('notes'); // nulos são omitidos, como na API Java
    const paid = await c.post(`/api/finance/transactions/${ok.body.id}/pay`, { amount: 1200 });
    expect(paid.body).toMatchObject({ status: 'PAID', paidAmount: 1200, paidDate: T });
    const future = await c.post(`/api/finance/transactions/${ok.body.id}/pay`, { date: '2999-01-01' });
    expect(future.body.code).toBe('FUTURE_DATE');
    const unpaid = await c.post(`/api/finance/transactions/${ok.body.id}/unpay`);
    expect(unpaid.body.status).toBe('OVERDUE');
    expect(unpaid.body).not.toHaveProperty('paidAmount');
  });

  it('isola os dados entre contas', async () => {
    const a = await setup();
    const b = await newUser();
    const t = await a.c.post('/api/finance/transactions', { kind: 'EXPENSE', description: 'Secreto', amount: 10,
      dueDate: T });
    expect((await b.put(`/api/finance/transactions/${t.body.id}`, { kind: 'EXPENSE', description: 'x', amount: 1,
      dueDate: T })).status).toBe(404);
    expect((await b.del(`/api/finance/transactions/${t.body.id}`)).status).toBe(404);
    expect((await b.get(`/api/finance/transactions?month=${M}`)).body).toEqual([]);
    const other = await b.post('/api/finance/transactions', { kind: 'EXPENSE', description: 'x', amount: 1,
      dueDate: T, categoryId: a.cat('Moradia') });
    expect(other.body.code).toBe('CATEGORY_NOT_FOUND');
  });

  it('copia os fixos do mês anterior uma única vez, ajustando o dia ao fim do mês', async () => {
    const { c, cat } = await setup();
    await c.post('/api/finance/transactions', { kind: 'EXPENSE', description: 'Academia', amount: 100,
      dueDate: `${PREV}-31`.replace(/-31$/, `-${new Date(Date.UTC(+PREV.slice(0, 4), +PREV.slice(5), 0)).getUTCDate()}`),
      categoryId: cat('Saúde'), fixed: true });
    await c.post('/api/finance/transactions', { kind: 'EXPENSE', description: 'Cinema', amount: 40, dueDate: `${PREV}-10` });
    let s = await c.get(`/api/finance/summary?month=${M}`);
    expect(s.body.hasFixedToCopy).toBe(true);
    const copied = await c.post(`/api/finance/months/${M}/copy-fixed`);
    expect(copied.status).toBe(200);
    expect(copied.body.map((t: any) => t.description)).toEqual(['Academia']);
    expect(copied.body[0].dueDate.slice(0, 7)).toBe(M);
    expect((await c.post(`/api/finance/months/${M}/copy-fixed`)).body.code).toBe('NOTHING_TO_COPY');
    s = await c.get(`/api/finance/summary?month=${M}`);
    expect(s.body.hasFixedToCopy).toBe(false);
    // A cópia da cópia aponta para o original: não duplica no mês seguinte.
    expect((await c.post(`/api/finance/months/${NEXT}/copy-fixed`)).body).toHaveLength(1);
    expect((await c.post(`/api/finance/months/${NEXT}/copy-fixed`)).status).toBe(409);
  });

  it('resumo: previsto × realizado, fixos, categorias com limite e histórico de 6 meses', async () => {
    const { c, cat } = await setup();
    const tx = (body: object) => c.post('/api/finance/transactions', body);
    await tx({ kind: 'INCOME', description: 'Salário', amount: 1500, dueDate: `${M}-04`, categoryId: cat('Salário', 'INCOME'),
      paidDate: `${M}-01` < T ? `${M}-01` : T, fixed: true });
    await tx({ kind: 'EXPENSE', description: 'Barbeiro', amount: 120, dueDate: `${M}-04`, fixed: true,
      categoryId: cat('Compras') });
    await tx({ kind: 'EXPENSE', description: 'Fatura', amount: 1057, dueDate: `${M}-23` });
    await tx({ kind: 'EXPENSE', description: 'Mês passado', amount: 200, dueDate: `${PREV}-15` });
    await c.put(`/api/finance/budgets/${M}`, { limits: [{ categoryId: cat('Compras'), amount: 100 }] });
    const s = (await c.get(`/api/finance/summary?month=${M}`)).body;
    expect(s.income).toEqual({ total: 1500, realized: 1500, pending: 0 });
    expect(s.expense).toEqual({ total: 1177, realized: 0, pending: 1177 });
    expect(s.balanceProjected).toBe(323);
    expect(s.balanceRealized).toBe(1500);
    expect(s.fixedExpenses).toBe(120);
    expect(s.variableExpenses).toBe(1057);
    expect(s.history).toHaveLength(6);
    expect(s.history[5]).toEqual({ month: M, income: 1500, expense: 1177 });
    expect(s.expenseChangePercent).toBe(489); // (1177 - 200) / 200 = 488,5% -> 489
    const compras = s.byCategory.find((x: any) => x.name === 'Compras');
    expect(compras).toMatchObject({ total: 120, limit: 100, percent: 120, over: true });
    expect(s.byCategory.find((x: any) => x.name === 'Sem categoria').total).toBe(1057);
  });

  it('limites: só categorias de despesa, sem repetir, e cópia do mês anterior', async () => {
    const { c, cat } = await setup();
    expect((await c.put(`/api/finance/budgets/${PREV}`, { limits: [{ categoryId: cat('Salário', 'INCOME'), amount: 1 }] }))
      .body.code).toBe('CATEGORY_KIND');
    expect((await c.put(`/api/finance/budgets/${PREV}`, { limits: [{ categoryId: cat('Lazer'), amount: 1 },
      { categoryId: cat('Lazer'), amount: 2 }] })).body.code).toBe('DUPLICATE_CATEGORY');
    expect((await c.put(`/api/finance/budgets/${PREV}`, { limits: [{ categoryId: cat('Lazer'), amount: 0 }] }))
      .body.errors).toEqual({ 'limits[0].amount': 'O limite deve ser positivo.' });
    await c.put(`/api/finance/budgets/${PREV}`, { limits: [{ categoryId: cat('Lazer'), amount: 300 }] });
    const copied = await c.post(`/api/finance/budgets/${M}/copy-previous`);
    expect(copied.body).toEqual([{ categoryId: cat('Lazer'), amount: 300 }]);
    expect((await c.post(`/api/finance/budgets/${M}/copy-previous`)).body.code).toBe('BUDGET_EXISTS');
  });

  it('dívidas: estimativa de quitação, pagamento vira despesa paga e abate o saldo', async () => {
    const { c } = await setup();
    const d = await c.post('/api/finance/debts', { creditor: 'Nubank', originalAmount: 1000, monthlyInterestRate: 2.5,
      minimumPayment: 100, dueDay: 23 });
    expect(d.status).toBe(201);
    expect(d.body).toMatchObject({ balance: 1000, paidPercent: 0, monthsToPayOff: 12, neverPaysOff: false,
      monthlyInterestRate: 2.5 });
    const never = await c.post('/api/finance/debts', { creditor: 'Agiota', originalAmount: 1000, monthlyInterestRate: 15,
      minimumPayment: 100 });
    expect(never.body.neverPaysOff).toBe(true);
    const paid = await c.post(`/api/finance/debts/${d.body.id}/payments`, { amount: 250 });
    expect(paid.body).toMatchObject({ balance: 750, paidPercent: 25 });
    expect(paid.body.payments[0]).toMatchObject({ description: 'Pagamento: Nubank', amount: 250, status: 'PAID' });
    await c.post(`/api/finance/debts/${d.body.id}/payments`, { amount: 5000 });
    expect((await c.post(`/api/finance/debts/${d.body.id}/payments`, { amount: 1 })).body.code).toBe('DEBT_PAID');
    expect((await c.get(`/api/finance/summary?month=${M}`)).body.debtBalance).toBe(1000);
  });

  it('caixinhas: meta, sugestão mensal, retirada sem saldo negativo', async () => {
    const { c } = await setup();
    const s = await c.post('/api/finance/savings', { name: 'Reserva', kind: 'EMERGENCY', targetAmount: 1500,
      targetDate: `${shiftMonth(M, 2)}-28` });
    expect(s.body).toMatchObject({ balance: 0, progress: 0, remaining: 1500, monthsLeft: 3, suggestedMonthly: 500 });
    const dep = await c.post(`/api/finance/savings/${s.body.id}/moves`, { amount: 500, note: 'dia 04' });
    expect(dep.body).toMatchObject({ balance: 500, progress: 33, suggestedMonthly: 333.34 });
    expect((await c.post(`/api/finance/savings/${s.body.id}/moves`, { amount: -600 })).body.code)
      .toBe('INSUFFICIENT_BALANCE');
    await c.post(`/api/finance/savings/${s.body.id}/moves`, { amount: -100 });
    const depositId = dep.body.moves[0].id;
    expect((await c.del(`/api/finance/savings/${s.body.id}/moves/${depositId}`)).body.code).toBe('INSUFFICIENT_BALANCE');
    expect((await c.post('/api/finance/savings', { name: 'X', kind: 'GOAL',
      goalId: '00000000-0000-4000-8000-000000000000' })).body.code).toBe('GOAL_NOT_FOUND');
    expect((await c.get(`/api/finance/summary?month=${M}`)).body.savingsBalance).toBe(400);
  });

  it('importa CSV: prévia detecta colunas e duplicados; importação não repete', async () => {
    const { c, cat } = await setup();
    const csv = 'Data;Descrição;Valor;Saldo\n01/01/2026;Padaria;-12,50;100\n02/01/2026;Pix recebido;1.234,56;0\n'
      + '31/02/2026;Inválida;-1;0\n03/01/2999;Futuro;-5;0\n';
    const p = await c.post('/api/finance/import/preview', { content: csv });
    expect(p.status).toBe(200);
    expect(p.body).toMatchObject({ dateColumn: 0, descriptionColumn: 1, amountColumn: 2, valid: 2, invalid: 2, duplicates: 0 });
    expect(p.body.rows[0]).toMatchObject({ date: '2026-01-01', amount: 12.5, kind: 'EXPENSE' });
    expect(p.body.rows[1]).toMatchObject({ amount: 1234.56, kind: 'INCOME' });
    const rows = p.body.rows.filter((r: any) => !r.error)
      .map((r: any) => ({ date: r.date, description: r.description, amount: r.amount, kind: r.kind }));
    const imp = await c.post('/api/finance/import', { rows, expenseCategoryId: cat('Alimentação') });
    expect(imp.body).toEqual({ created: 2, skippedDuplicates: 0 });
    expect((await c.post('/api/finance/import', { rows })).body).toEqual({ created: 0, skippedDuplicates: 2 });
    expect((await c.post('/api/finance/import/preview', { content: csv })).body.duplicates).toBe(2);
    const jan = (await c.get('/api/finance/transactions?month=2026-01')).body;
    expect(jan[0]).toMatchObject({ description: 'Padaria', status: 'PAID', categoryName: 'Alimentação',
      notes: 'Importado de extrato CSV.' });
    expect((await c.post('/api/finance/import/preview', { content: 'a;b\n1;2' })).body.code).toBe('CSV_UNREADABLE');
  });

  it('exporta os dados da conta', async () => {
    const { c } = await setup();
    await c.post('/api/finance/transactions', { kind: 'EXPENSE', description: 'x', amount: 1, dueDate: T });
    const r = await c.get('/api/users/me/export');
    expect(r.headers.get('content-disposition')).toContain('assistente-cg-dados.json');
    expect(r.body.finance.transactions).toHaveLength(1);
    expect(r.body.finance.categories.length).toBeGreaterThan(0);
  });
});
