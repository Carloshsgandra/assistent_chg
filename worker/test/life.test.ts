import { describe, expect, it } from 'vitest';
import { newUser, today } from './client';

const T = today();
const addDays = (d: string, n: number) => {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
const WEEKDAYS = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
const weekday = (d: string) => WEEKDAYS[new Date(`${d}T00:00:00Z`).getUTCDay()];
const ALL_DAYS = WEEKDAYS;

describe('agenda e hábitos', () => {
  it('cria compromisso recorrente, lista ocorrências e pula um dia', async () => {
    const c = await newUser();
    const e = await c.post('/api/events', { title: ' Academia ', category: 'TRAINING', kind: 'FIXED', date: T,
      startTime: '07:00', endTime: '08:30', repeatDays: [weekday(T)] });
    expect(e.status).toBe(201);
    expect(e.body).toMatchObject({ title: 'Academia', startTime: '07:00:00', endTime: '08:30:00',
      repeatDays: [weekday(T)], skippedDates: [] });
    await c.post('/api/events', { title: 'Feriado', category: 'FAMILY', kind: 'FIXED', date: T });

    const occ = (await c.get(`/api/events?from=${T}&to=${addDays(T, 13)}`)).body as any[];
    expect(occ.filter((o) => o.title === 'Academia').map((o) => o.date)).toEqual([T, addDays(T, 7)]);
    expect(occ[0]).toMatchObject({ title: 'Feriado', allDay: true }); // dia inteiro primeiro

    const skip = await c.del(`/api/events/${e.body.id}/occurrences/${addDays(T, 7)}`);
    expect(skip.status).toBe(200);
    expect(skip.body.skippedDates).toEqual([addDays(T, 7)]);
    const after = (await c.get(`/api/events?from=${T}&to=${addDays(T, 13)}`)).body as any[];
    expect(after.filter((o) => o.title === 'Academia').map((o) => o.date)).toEqual([T]);
    expect((await c.del(`/api/events/${e.body.id}/occurrences/${addDays(T, 1)}`)).body.code).toBe('NO_OCCURRENCE');

    const dash = (await c.get('/api/dashboard')).body;
    expect(dash.events.map((o: any) => o.title)).toEqual(['Feriado', 'Academia']);
    expect(dash.load.eventMinutes).toBe(90);
  });

  it('valida compromisso', async () => {
    const c = await newUser();
    const r = await c.post('/api/events', { title: '', kind: 'X' });
    expect(r.status).toBe(400);
    expect(r.body.errors).toMatchObject({ title: 'Informe o título.', category: 'Escolha a área.',
      kind: 'Escolha o tipo.', date: 'Informe a data.' });
    const t = await c.post('/api/events', { title: 'a', category: 'WORK', kind: 'FIXED', date: T, startTime: '10:00',
      endTime: '09:00' });
    expect(t.body.code).toBe('INVALID_TIME');
    expect((await c.get('/api/events?from=2026-01-01&to=2026-12-31')).body.code).toBe('INVALID_RANGE');
  });

  it('marca hábito e calcula sequência', async () => {
    const c = await newUser();
    const h = await c.post('/api/habits', { name: 'Ler 10 páginas', days: ALL_DAYS });
    expect(h.status).toBe(201);
    expect(h.body).toMatchObject({ name: 'Ler 10 páginas', scheduledToday: true, doneToday: false, checks: [] });
    // Dias antes da criação do hábito não contam na sequência (como na versão Java).
    await c.put(`/api/habits/${h.body.id}/checks/${addDays(T, -1)}`);
    const done = await c.put(`/api/habits/${h.body.id}/checks/${T}`);
    expect(done.body).toMatchObject({ doneToday: true, stats: { streak: 1 } });
    expect((await c.put(`/api/habits/${h.body.id}/checks/${addDays(T, 1)}`)).body.code).toBe('FUTURE_DATE');
    const dash = (await c.get('/api/dashboard')).body;
    expect(dash.habits).toEqual([{ id: h.body.id, name: 'Ler 10 páginas', done: true, streak: 1 }]);
    expect(dash.week.habitConsistency).toBeGreaterThan(0);
    expect((await c.post('/api/habits', { name: 'x', days: [] })).body.errors.days)
      .toBe('Escolha ao menos um dia da semana.');
  });
});

describe('diário, decisões e saúde', () => {
  it('diário: registra e resume humor', async () => {
    const c = await newUser();
    const e = await c.post('/api/journal/entries', { kind: 'DAILY', content: 'Dia bom', mood: 4, energy: 3 });
    expect(e.status).toBe(201);
    expect(e.body).toMatchObject({ date: T, mood: 4 });
    expect((await c.post('/api/journal/entries', { kind: 'DAILY', content: 'x', date: addDays(T, 1) })).body.code)
      .toBe('FUTURE_DATE');
    const ins = (await c.get('/api/journal/insights')).body;
    expect(ins).toMatchObject({ entries30: 1, avgMood30: 4, avgEnergy30: 3 });
    expect(((await c.get('/api/journal/entries')).body as any[]).length).toBe(1);
  });

  it('decisões: revisão vencida vira alerta', async () => {
    const c = await newUser();
    const d = await c.post('/api/decisions', { title: 'Trocar de emprego?', status: 'DECIDED', decision: 'Ficar',
      decidedOn: addDays(T, -10), reviewDate: T });
    expect(d.status).toBe(201);
    expect(d.body.reviewDue).toBe(true);
    const alerts = (await c.get('/api/dashboard')).body.alerts.map((a: any) => a.code);
    expect(alerts).toContain('DECISIONS_TO_REVIEW');
    expect((await c.post('/api/decisions', { title: 'x', status: 'DECIDED' })).body.code).toBe('DECISION_REQUIRED');
  });

  it('saúde: treino, sono e visão geral', async () => {
    const c = await newUser();
    expect((await c.post('/api/health/workouts', { kind: 'STRENGTH', minutes: 45 })).status).toBe(201);
    const s = await c.put('/api/health/sleep', { date: T, hours: 7.5, quality: 4 });
    expect(s.body).toMatchObject({ date: T, hours: 7.5 });
    await c.put('/api/health/sleep', { date: T, hours: 6.25 }); // mesma noite: substitui
    const o = (await c.get('/api/health/overview')).body;
    expect(o).toMatchObject({ workoutsThisWeek: 1, minutesThisWeek: 45, nightsLogged7: 1, avgSleep7: 6.3 });
    expect((await c.get('/api/health')).body).toEqual({ status: 'UP' }); // health check segue público
  });
});

describe('estudos e carreira', () => {
  it('estudos: disciplina, sessão com revisões, prova e visão geral', async () => {
    const c = await newUser();
    const s = await c.post('/api/studies/subjects', { name: 'Cálculo', kind: 'COLLEGE', weeklyGoalMinutes: 120 });
    expect(s.status).toBe(201);
    expect((await c.post('/api/studies/subjects', { name: 'cálculo', kind: 'COLLEGE' })).body.code)
      .toBe('SUBJECT_EXISTS');
    const ses = await c.post('/api/studies/sessions', { subjectId: s.body.id, minutes: 50, kind: 'STUDY',
      content: 'Limites', date: addDays(T, -1), scheduleReviews: true });
    expect(ses.status).toBe(201);
    expect(ses.body).toMatchObject({ subjectName: 'Cálculo', pendingReviews: 3, date: addDays(T, -1) });
    const reviews = (await c.get('/api/studies/reviews')).body as any[];
    expect(reviews).toHaveLength(1);
    expect((await c.post(`/api/studies/reviews/${reviews[0].id}/complete`)).status).toBe(204);
    expect((await c.post(`/api/studies/reviews/${reviews[0].id}/complete`)).body.code).toBe('REVIEW_DONE');

    const a = await c.post('/api/studies/assessments', { subjectId: s.body.id, kind: 'EXAM', title: 'P1',
      dueDate: addDays(T, 2), weight: 2, grade: 8, maxGrade: 10 });
    expect(a.body).toMatchObject({ grade: 8, maxGrade: 10, done: true });
    await c.post('/api/studies/assessments', { subjectId: s.body.id, kind: 'EXAM', title: 'P2', dueDate: addDays(T, 1) });
    expect((await c.post('/api/studies/assessments', { subjectId: s.body.id, kind: 'EXAM', title: 'x', dueDate: T,
      grade: 11, maxGrade: 10 })).body.code).toBe('GRADE_ABOVE_MAX');

    const o = (await c.get('/api/studies/overview')).body;
    expect(o.subjects[0]).toMatchObject({ average: 8, nextAssessment: { title: 'P2' } });
    expect(o.upcoming.map((x: any) => x.title)).toEqual(['P2']);
    expect((await c.get('/api/dashboard')).body.alerts.map((x: any) => x.code)).toContain('ASSESSMENTS_SOON');

    const areas = await c.post('/api/studies/subjects/programming-areas');
    expect(areas.status).toBe(201);
    expect((await c.post('/api/studies/subjects/programming-areas')).body.code).toBe('AREAS_EXIST');
    expect((await c.post('/api/studies/materials', { subjectId: s.body.id, title: 'Livro', url: 'ftp://x' }))
      .body.errors.url).toBe('Use um link http(s).');
  });

  it('carreira: competência com histórico, trajetória e salário', async () => {
    const c = await newUser();
    const sk = await c.post('/api/career/skills', { name: 'Java', kind: 'TECHNICAL', level: 2, targetLevel: 4 });
    expect(sk.status).toBe(201);
    expect(sk.body.history).toEqual([{ date: T, level: 2 }]);
    const up = await c.put(`/api/career/skills/${sk.body.id}`, { name: 'Java', kind: 'TECHNICAL', level: 3,
      targetLevel: 4 });
    expect(up.body.history).toHaveLength(2);
    await c.post('/api/career/entries', { kind: 'PROJECT', title: 'Assistente', status: 'IN_PROGRESS',
      startDate: '2026-01-01', portfolio: true });
    expect((await c.post('/api/career/entries', { kind: 'COURSE', title: 'x', status: 'DONE', startDate: '2026-02-01',
      endDate: '2026-01-01' })).body.code).toBe('END_BEFORE_START');
    await c.post('/api/career/salaries', { date: '2026-01-01', amount: 4000, kind: 'ACTUAL' });
    await c.post('/api/career/salaries', { date: '2026-01-01', amount: 6500.5, kind: 'TARGET' });
    const o = (await c.get('/api/career/overview')).body;
    expect(o).toMatchObject({ skills: 1, portfolioItems: 1, gapToTarget: 2500.5,
      biggestGaps: [{ name: 'Java' }], inProgress: [{ title: 'Assistente' }] });
  });
});

describe('revisão e relatórios', () => {
  it('revisão da semana junta os módulos', async () => {
    const c = await newUser();
    const t = await c.post('/api/tasks', { title: 'Feita' });
    await c.post(`/api/tasks/${t.body.id}/complete`);
    await c.post('/api/health/workouts', { kind: 'WALK', minutes: 30 });
    const r = (await c.get('/api/reviews?period=WEEK')).body;
    expect(r).toMatchObject({ period: 'WEEK', inProgress: true, tasks: { completed: 1, completedTitles: ['Feita'] },
      health: { workouts: 1, workoutMinutes: 30 } });
    expect(r.previous.workouts).toBe(0);
    expect((await c.get('/api/reviews?period=MONTH')).body.money.incomeMonthTotal).toBe(0);
    expect((await c.get(`/api/reviews?date=${addDays(T, 40)}`)).body.code).toBe('FUTURE_PERIOD');
    expect((await c.get('/api/reviews?period=YEAR')).body.code).toBe('INVALID_PARAMETER');
  });

  it('relatórios: tendências, finanças e padrões', async () => {
    const c = await newUser();
    const tr = (await c.get('/api/reports/trends?weeks=4')).body;
    expect(tr.weeks).toHaveLength(4);
    expect((await c.get('/api/reports/trends?weeks=2')).body.code).toBe('INVALID_RANGE');
    const fin = (await c.get('/api/reports/finance?months=3')).body;
    expect(fin.months).toHaveLength(3);
    const p = (await c.get('/api/reports/patterns')).body;
    expect(p.found).toEqual([]);
    expect(p.insufficient).toHaveLength(5);
  });

  it('exportação inclui os módulos novos', async () => {
    const c = await newUser();
    await c.post('/api/habits', { name: 'Água', days: ALL_DAYS });
    const r = (await c.get('/api/users/me/export')).body;
    expect(Object.keys(r)).toEqual(expect.arrayContaining(['events', 'habits', 'journal', 'decisions', 'health',
      'studies', 'career']));
    expect(r.habits[0].name).toBe('Água');
  });
});

describe('cores, deslocamento, foco e medidas', () => {
  it('compromisso guarda cor e deslocamento, e o painel soma o deslocamento na carga do dia', async () => {
    const c = await newUser();
    const e = await c.post('/api/events', { title: 'Consulta', category: 'HEALTH', kind: 'FIXED', date: T,
      startTime: '14:00', endTime: '15:00', color: 'PURPLE', travelBefore: 30, travelAfter: 25 });
    expect(e.status).toBe(201);
    expect(e.body).toMatchObject({ color: 'PURPLE', travelBefore: 30, travelAfter: 25 });
    const occ = (await c.get(`/api/events?from=${T}&to=${T}`)).body[0];
    expect(occ).toMatchObject({ color: 'PURPLE', travelBefore: 30, travelAfter: 25 });
    const dash = (await c.get('/api/dashboard')).body;
    expect(dash.load).toMatchObject({ eventMinutes: 60, travelMinutes: 55, totalMinutes: 115 });
    const bad = await c.post('/api/events', { title: 'x', category: 'WORK', kind: 'FIXED', date: T, color: 'NEON',
      travelBefore: 601 });
    expect(bad.body.errors).toEqual({ color: 'Valor inválido.', travelBefore: 'Deslocamento de 0 a 600 minutos.' });
    // Sem cor e sem deslocamento: valores padrão.
    const plain = await c.put(`/api/events/${e.body.id}`, { title: 'Consulta', category: 'HEALTH', kind: 'FIXED', date: T });
    expect(plain.body).toMatchObject({ travelBefore: 0, travelAfter: 0 });
    expect(plain.body.color).toBeUndefined(); // nulos saem da resposta
  });

  it('registra ciclos de foco ligados a tarefa e resume o dia e a semana', async () => {
    const c = await newUser();
    const t = (await c.post('/api/tasks', { title: 'Relatório' })).body;
    const f = await c.post('/api/focus/sessions', { minutes: 25, taskId: t.id });
    expect(f.status).toBe(201);
    expect(f.body).toMatchObject({ date: T, minutes: 25, taskTitle: 'Relatório' });
    await c.post('/api/focus/sessions', { minutes: 25, date: addDays(T, -2), label: 'Leitura' });
    const s = (await c.get('/api/focus/summary')).body;
    expect(s.today).toEqual({ sessions: 1, minutes: 25 });
    expect(s.week).toEqual({ sessions: 2, minutes: 50 });
    expect(s.days).toHaveLength(7);
    expect((await c.post('/api/focus/sessions', { minutes: 25, date: addDays(T, 1) })).body.code).toBe('FUTURE_DATE');
    expect((await c.post('/api/focus/sessions', { minutes: 0 })).body.errors.minutes).toBe('De 1 a 180 minutos.');
    const other = await newUser();
    expect((await other.post('/api/focus/sessions', { minutes: 25, taskId: t.id })).body.code).toBe('TASK_NOT_FOUND');
    expect((await other.del(`/api/focus/sessions/${f.body.id}`)).status).toBe(404);
    expect((await c.del(`/api/focus/sessions/${f.body.id}`)).status).toBe(204);
  });

  it('acompanhamento físico: uma medida por dia, substitui ao repetir a data e valida limites', async () => {
    const c = await newUser();
    const a = await c.put('/api/health/body', { date: addDays(T, -30), weight: 82.4, waist: 90 });
    expect(a.status).toBe(200);
    expect(a.body).toMatchObject({ weight: 82.4, waist: 90 });
    expect(a.body.bodyFat).toBeUndefined();
    await c.put('/api/health/body', { weight: 80.15, bodyFat: 18.5 });
    const again = await c.put('/api/health/body', { weight: 80.1, bodyFat: 18.5, notes: 'manhã' });
    const list = (await c.get('/api/health/body')).body;
    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({ id: again.body.id, date: T, weight: 80.1, notes: 'manhã' });
    expect((await c.put('/api/health/body', {})).body.code).toBe('BODY_EMPTY');
    expect((await c.put('/api/health/body', { weight: 10 })).body.errors.weight).toBe('Peso entre 20 e 400 kg.');
    expect((await c.put('/api/health/body', { weight: 80, date: addDays(T, 1) })).body.code).toBe('FUTURE_DATE');
    const exp = (await c.get('/api/users/me/export')).body;
    expect(exp.health.body).toHaveLength(2);
    expect(exp.focus).toEqual([]);
    expect((await c.del(`/api/health/body/${list[1].id}`)).status).toBe(204);
  });
});
