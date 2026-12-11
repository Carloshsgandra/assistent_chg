import { describe, expect, it } from 'vitest';
import { newUser, today } from './client';

const T = today();
const addDays = (d: string, n: number) => {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
const Y = addDays(T, -1);
const TM = addDays(T, 1);

describe('tarefas', () => {
  it('cria, lista por visão, edita e apaga', async () => {
    const c = await newUser();
    const a = await c.post('/api/tasks', { title: '  Pagar condomínio ', important: true, urgent: true, dueDate: Y,
      estimateMinutes: 15, area: 'FINANCE' });
    expect(a.status).toBe(201);
    expect(a.body).toMatchObject({ title: 'Pagar condomínio', status: 'OPEN', quadrant: 'DO', overdue: true,
      recurrence: 'NONE', estimateMinutes: 15, area: 'FINANCE' });
    expect(a.body.notes).toBeUndefined(); // nulos omitidos como na API Java
    await c.post('/api/tasks', { title: 'Estudar', plannedDate: T, important: true });
    await c.post('/api/tasks', { title: 'Comprar pão', plannedDate: TM, urgent: true });
    await c.post('/api/tasks', { title: 'Ler livro' });

    const titles = async (view: string) => ((await c.get(`/api/tasks?view=${view}`)).body as any[]).map((t) => t.title);
    expect(await titles('TODAY')).toEqual(['Pagar condomínio', 'Estudar']);
    expect(await titles('OVERDUE')).toEqual(['Pagar condomínio']);
    expect(await titles('UPCOMING')).toEqual(['Comprar pão']);
    expect(await titles('NO_DATE')).toEqual(['Ler livro']);
    expect(await titles('OPEN')).toEqual(['Pagar condomínio', 'Estudar', 'Comprar pão', 'Ler livro']);

    const up = await c.put(`/api/tasks/${a.body.id}`, { title: 'Pagar condomínio', dueDate: TM, important: false });
    expect(up.body).toMatchObject({ overdue: false, quadrant: 'DROP', dueDate: TM });
    expect((await c.del(`/api/tasks/${a.body.id}`)).status).toBe(204);
    expect((await c.get(`/api/tasks/${a.body.id}`)).body.code).toBe('TASK_NOT_FOUND');
  });

  it('valida campos e regras', async () => {
    const c = await newUser();
    const bad = await c.post('/api/tasks', { title: ' ', estimateMinutes: 0 });
    expect(bad.status).toBe(400);
    expect(bad.body.errors).toEqual({ title: 'Descreva a tarefa.', estimateMinutes: 'Estimativa mínima de 1 minuto.' });
    const rec = await c.post('/api/tasks', { title: 'x', recurrence: 'DAILY' });
    expect(rec.body.code).toBe('RECURRENCE_NEEDS_DATE');
    const goal = await c.post('/api/tasks', { title: 'x', goalId: crypto.randomUUID() });
    expect(goal.body.code).toBe('GOAL_NOT_FOUND');
    expect((await c.get('/api/tasks?view=XYZ')).body.code).toBe('INVALID_PARAMETER');
  });

  it('conclui recorrente criando a próxima uma vez só e reabre', async () => {
    const c = await newUser();
    const t = (await c.post('/api/tasks', { title: 'Academia', plannedDate: '2026-12-11', recurrence: 'WEEKDAYS' })).body;
    const done = await c.post(`/api/tasks/${t.id}/complete`);
    expect(done.status).toBe(200);
    expect(done.body.task.status).toBe('DONE');
    expect(done.body.next).toMatchObject({ title: 'Academia', plannedDate: '2026-12-14', status: 'OPEN' }); // sexta → segunda
    expect((await c.post(`/api/tasks/${t.id}/complete`)).body.code).toBe('TASK_NOT_OPEN');
    await c.post(`/api/tasks/${t.id}/reopen`);
    const again = await c.post(`/api/tasks/${t.id}/complete`);
    expect(again.body.next).toBeUndefined(); // já gerou a próxima antes
    const doneList = (await c.get('/api/tasks?view=DONE')).body;
    expect(doneList.map((x: any) => x.id)).toEqual([t.id]);
  });

  it('prioridades do dia: no máximo três, só abertas, por dia', async () => {
    const c = await newUser();
    const ids = [];
    for (const title of ['a', 'b', 'c', 'd']) ids.push((await c.post('/api/tasks', { title })).body.id);
    const many = await c.put('/api/tasks/priorities', { taskIds: ids });
    expect(many.body.code).toBe('TOO_MANY_PRIORITIES');
    const set = await c.put('/api/tasks/priorities', { taskIds: [ids[2], ids[0], ids[2]] });
    expect(set.body.map((t: any) => t.title)).toEqual(['c', 'a']);
    await c.post(`/api/tasks/${ids[0]}/complete`);
    // Concluída que já estava na lista pode continuar; nova concluída não entra.
    expect((await c.put('/api/tasks/priorities', { taskIds: [ids[0], ids[1]] })).status).toBe(200);
    await c.post(`/api/tasks/${ids[3]}/complete`);
    expect((await c.put('/api/tasks/priorities', { taskIds: [ids[3]] })).body.code).toBe('TASK_NOT_OPEN');
    expect((await c.get(`/api/tasks/priorities?date=${TM}`)).body).toEqual([]);
    const other = await newUser();
    expect((await other.put('/api/tasks/priorities', { taskIds: [ids[1]] })).body.code).toBe('TASK_NOT_FOUND');
  });
});

describe('metas', () => {
  it('cria com métrica, calcula progresso e conta tarefas vinculadas', async () => {
    const c = await newUser();
    const g = await c.post('/api/goals', { title: 'Juntar entrada da moto', category: 'MONEY', targetYear: 2027,
      metricUnit: 'R$', metricStart: 0, metricCurrent: 1966, metricTarget: 7864 });
    expect(g.status).toBe(201);
    expect(g.body).toMatchObject({ progress: 25, progressSource: 'METRIC', hasPlan: false, openTasks: 0,
      metricTarget: 7864, status: 'ACTIVE', milestones: [] });
    await c.post('/api/tasks', { title: 'Guardar R$ 500', goalId: g.body.id });
    const t2 = (await c.post('/api/tasks', { title: 'Vender bicicleta', goalId: g.body.id })).body;
    await c.post(`/api/tasks/${t2.id}/complete`);
    const got = (await c.get(`/api/goals/${g.body.id}`)).body;
    expect(got).toMatchObject({ openTasks: 1, doneTasks: 1, hasPlan: true });
    expect((await c.get(`/api/tasks?goalId=${g.body.id}`)).body).toHaveLength(2);
  });

  it('etapas: adiciona, conclui, remove; progresso pelas etapas', async () => {
    const c = await newUser();
    const g = (await c.post('/api/goals', { title: 'Tirar CNH', category: 'PERSONAL_GROWTH', targetYear: 2027 })).body;
    expect(g.progressSource).toBe('NONE');
    let r = await c.post(`/api/goals/${g.id}/milestones`, { title: 'Exame médico', done: true });
    expect(r.status).toBe(201);
    r = await c.post(`/api/goals/${g.id}/milestones`, { title: 'Prova teórica' });
    r = await c.post(`/api/goals/${g.id}/milestones`, { title: 'Prova prática' });
    expect(r.body).toMatchObject({ progress: 33, progressSource: 'MILESTONES', hasPlan: true });
    const [m1, m2] = r.body.milestones;
    expect(m1.done).toBe(true);
    r = await c.put(`/api/goals/${g.id}/milestones/${m2.id}`, { title: 'Prova teórica', done: true });
    expect(r.body.progress).toBe(67);
    r = await c.del(`/api/goals/${g.id}/milestones/${m1.id}`);
    expect(r.body.milestones.map((m: any) => m.title)).toEqual(['Prova teórica', 'Prova prática']);
    expect((await c.put(`/api/goals/${g.id}/milestones/${m1.id}`, { title: 'x' })).body.code).toBe('MILESTONE_NOT_FOUND');
  });

  it('valida regras, filtra e apaga desvinculando tarefas e caixinhas', async () => {
    const c = await newUser();
    expect((await c.post('/api/goals', { title: 'x', category: 'MONEY', targetYear: 2027, metricCurrent: 1 })).body.code)
      .toBe('METRIC_TARGET_REQUIRED');
    expect((await c.post('/api/goals', { title: 'x', category: 'MONEY', targetYear: 2027, deadline: '2028-01-01' }))
      .body.code).toBe('DEADLINE_AFTER_YEAR');
    const bad = await c.post('/api/goals', { title: '', targetYear: 1999 });
    expect(bad.body.errors).toEqual({ title: 'Informe o objetivo.', category: 'Escolha uma categoria.',
      targetYear: 'Ano inválido.' });
    const g = (await c.post('/api/goals', { title: 'Reserva', category: 'MONEY', targetYear: 2027 })).body;
    await c.post('/api/goals', { title: 'Viagem', category: 'EXPERIENCES', targetYear: 2028, status: 'ABANDONED' });
    expect((await c.get('/api/goals?year=2027')).body.map((x: any) => x.title)).toEqual(['Reserva']);
    expect((await c.get('/api/goals?status=ABANDONED')).body.map((x: any) => x.title)).toEqual(['Viagem']);
    const t = (await c.post('/api/tasks', { title: 'Guardar', goalId: g.id })).body;
    const box = await c.post('/api/finance/savings', { name: 'Reserva', kind: 'EMERGENCY', targetAmount: 1500, goalId: g.id });
    expect(box.status).toBe(201);
    expect((await c.del(`/api/goals/${g.id}`)).status).toBe(204);
    expect((await c.get(`/api/tasks/${t.id}`)).body.goalId).toBeUndefined();
    expect((await c.get('/api/finance/savings')).body[0].goalId).toBeUndefined();
    const other = await newUser();
    expect((await other.get(`/api/goals/${g.id}`)).body.code).toBe('GOAL_NOT_FOUND');
  });
});

describe('painel', () => {
  it('monta o dia com prioridades, tarefas, metas, carga e alertas', async () => {
    const c = await newUser();
    const p = (await c.post('/api/tasks', { title: 'Prioridade', plannedDate: T, estimateMinutes: 600 })).body;
    await c.post('/api/tasks', { title: 'Atrasada', dueDate: Y, estimateMinutes: 30 });
    await c.post('/api/tasks', { title: 'Sem estimativa', plannedDate: T });
    await c.put('/api/tasks/priorities', { taskIds: [p.id] });
    await c.post('/api/goals', { title: 'Sem plano', category: 'HEALTH', targetYear: 2027, deadline: '2026-01-01' });
    const cats = (await c.post('/api/finance/categories/defaults')).body;
    const cat = cats.find((x: any) => x.kind === 'EXPENSE').id;
    await c.post('/api/finance/transactions', { kind: 'EXPENSE', description: 'Luz', amount: 120, dueDate: Y,
      categoryId: cat });
    const d = (await c.get('/api/dashboard')).body;
    expect(d.date).toBe(T);
    expect(d.priorities.map((t: any) => t.title)).toEqual(['Prioridade']);
    expect(d.todayTasks.map((t: any) => t.title)).toEqual(['Atrasada', 'Sem estimativa']);
    expect(d).toMatchObject({ todayTasksTotal: 2, overdueTotal: 1, events: [], habits: [],
      load: { eventMinutes: 0, taskMinutes: 630, tasksWithoutEstimate: 1 },
      week: { tasksCompleted: 0, openTasks: 3 } });
    expect(d.goals[0]).toMatchObject({ title: 'Sem plano', hasPlan: false });
    expect(d.alerts.map((a: any) => a.code)).toEqual(['OVERDUE_TASKS', 'OVERLOADED_DAY', 'GOALS_WITHOUT_PLAN',
      'GOALS_PAST_DEADLINE', 'BILLS_OVERDUE']);
    expect(d.alerts[1].message).toContain('10h30');
  });

  it('exporta tarefas e metas junto com os dados', async () => {
    const c = await newUser();
    await c.post('/api/tasks', { title: 'Exportar' });
    await c.post('/api/goals', { title: 'Meta', category: 'CAREER', targetYear: 2027 });
    const e = (await c.get('/api/users/me/export')).body;
    expect(e.tasks.map((t: any) => t.title)).toEqual(['Exportar']);
    expect(e.goals.map((g: any) => g.title)).toEqual(['Meta']);
  });
});
