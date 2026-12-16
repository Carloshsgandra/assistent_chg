import { describe, expect, it } from 'vitest';
import { BASE, newUser, today } from './client';

const T = today();
const M = T.slice(0, 7);

const quick = async (key: string, path: string, body?: unknown) => {
  const r = await fetch(`${BASE}/api/quick/${path}`, { method: body ? 'POST' : 'GET',
    headers: { 'X-Atalho-Key': key, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: (await r.json()) as any };
};

describe('widget e lançamentos', () => {
  it('chave lança uma vez só, não abre o resto da API e pode ser revogada', async () => {
    const c = await newUser();
    const { body: k } = await c.post('/api/finance/shortcut-keys', { name: 'iPhone' });
    const entry = { kind: 'EXPENSE', amount: 12.5, requestId: 'abc' };
    const first = await quick(k.key, 'entries', entry);
    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({ description: 'Gasto', duplicate: false, balance: -12.5 });
    expect((await quick(k.key, 'entries', entry)).body.duplicate).toBe(true);
    expect((await quick(k.key, 'entries', { kind: 'EXPENSE', amount: 0 })).status).toBe(400);
    expect((await quick(k.key, 'overview')).body).toMatchObject({ spentToday: 12.5, expense: 12.5 });
    const other = await fetch(`${BASE}/api/finance/transactions`, { headers: { 'X-Atalho-Key': k.key } });
    expect(other.status).toBe(401);
    expect((await quick('cg_errada', 'overview')).status).toBe(401);
    expect((await (await newUser()).del(`/api/finance/shortcut-keys/${k.id}`)).status).toBe(404);
    expect((await c.del(`/api/finance/shortcut-keys/${k.id}`)).status).toBe(204);
    expect((await quick(k.key, 'entries', entry)).body.code).toBe('INVALID_KEY');
  });

  it('limita a 5 chaves', async () => {
    const c = await newUser();
    for (let i = 0; i < 5; i++) expect((await c.post('/api/finance/shortcut-keys', { name: 'x' })).status).toBe(201);
    expect((await c.post('/api/finance/shortcut-keys', { name: 'x' })).status).toBe(409);
  });

  it('parcela os centavos e exclui esta e as próximas', async () => {
    const c = await newUser();
    const r = await c.post('/api/finance/transactions/installments',
      { count: 3, transaction: { kind: 'EXPENSE', description: 'TV', amount: 100, dueDate: `${M}-01` } });
    expect(r.status).toBe(201);
    expect(r.body.map((t: any) => t.amount)).toEqual([33.34, 33.33, 33.33]);
    expect(r.body[2].description).toBe('TV (3/3)');
    expect((await c.del(`/api/finance/transactions/${r.body[1].id}?following=true`)).status).toBe(204);
    expect((await c.get(`/api/finance/transactions?month=${M}`)).body).toHaveLength(1);
  });

  it('ação em lote é privada e tudo ou nada', async () => {
    const c = await newUser();
    const { body: t } = await c.post('/api/finance/transactions',
      { kind: 'EXPENSE', description: 'Luz', amount: 80, dueDate: T });
    const pay = { ids: [t.id], action: 'PAY' };
    expect((await (await newUser()).post('/api/finance/transactions/bulk', pay)).status).toBe(404);
    expect((await c.post('/api/finance/transactions/bulk', pay)).body.affected).toBe(1);
    expect((await c.post('/api/finance/transactions/bulk', pay)).body.affected).toBe(0);
    const { body: cat } = await c.post('/api/finance/categories', { name: 'Salário', kind: 'INCOME' });
    expect((await c.post('/api/finance/transactions/bulk',
      { ids: [t.id], action: 'CATEGORIZE', categoryId: cat.id })).body.code).toBe('CATEGORY_KIND');
    expect((await c.post('/api/finance/transactions/bulk', { ids: [], action: 'DELETE' })).status).toBe(400);
    expect((await c.post('/api/finance/transactions/bulk', { ids: [t.id], action: 'DELETE' })).body.affected).toBe(1);
  });
});
