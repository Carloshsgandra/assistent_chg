import { beforeEach, describe, expect, it } from 'vitest';
import { BASE, newUser, today } from './client';

const CLAUDE = 'http://127.0.0.1:8797';
const TG = 'http://127.0.0.1:8798/__calls';
const SECRET = 'segredo-do-webhook-de-teste-123';

async function script(...replies: unknown[]) {
  await fetch(`${CLAUDE}/__script`, { method: 'POST', body: JSON.stringify(replies) });
}
async function claudeCalls(): Promise<{ headers: Record<string, string>; body: any }[]> {
  return (await fetch(`${CLAUDE}/__calls`)).json();
}
const text = (t: string) => ({ content: [{ type: 'text', text: t }], stop_reason: 'end_turn' });
const useTool = (id: string, name: string, input: unknown, extra: unknown[] = []) =>
  ({ content: [...extra, { type: 'tool_use', id, name, input }], stop_reason: 'tool_use' });

beforeEach(async () => {
  await fetch(`${CLAUDE}/__calls`, { method: 'DELETE' });
  await fetch(TG, { method: 'DELETE' });
});

describe('assistente: conversa', () => {
  it('responde, guarda a conversa e manda o pedido no formato certo', async () => {
    const c = await newUser();
    expect((await c.get('/api/assistant/status')).body).toEqual({ configured: true, model: 'claude-opus-5-5',
      provider: 'Anthropic', images: true, maxMessagesPerHour: 6 });
    await script(text('Olá! Como posso ajudar?'));
    const r = await c.post('/api/assistant/chat', { message: '  Oi,   tudo bem? ' });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ reply: { role: 'ASSISTANT', content: 'Olá! Como posso ajudar?', toolsUsed: [] },
      actions: [], truncated: false, refused: false });
    const req = (await claudeCalls())[0];
    expect(req.headers['anthropic-beta']).toContain('server-side-fallback-2026-07-01');
    expect(req.body).toMatchObject({ model: 'claude-opus-5-5', max_tokens: 16000, fallbacks: 'default',
      output_config: { effort: 'medium' }, messages: [{ role: 'user', content: 'Oi,   tudo bem?' }] });
    expect(req.body.thinking).toBeUndefined();
    expect(req.body.system).toContain(`, ${today()} (fuso America/Sao_Paulo)`);
    expect(req.body.tools.map((t: any) => t.name)).toEqual(['get_today', 'list_tasks', 'get_agenda',
      'get_finance_month', 'list_goals', 'get_health', 'get_review', 'get_trends', 'get_patterns', 'list_memories', 'propose_task', 'propose_plan_task', 'propose_memory']);

    // Segunda mensagem: o histórico volta só com o texto visível.
    await script(text('Segunda resposta'));
    await c.post('/api/assistant/chat', { conversationId: r.body.conversationId, message: 'De novo' });
    expect((await claudeCalls())[1].body.messages).toEqual([
      { role: 'user', content: 'Oi,   tudo bem?' }, { role: 'assistant', content: 'Olá! Como posso ajudar?' },
      { role: 'user', content: 'De novo' }]);

    const list = (await c.get('/api/assistant/conversations')).body;
    expect(list).toEqual([expect.objectContaining({ id: r.body.conversationId, title: 'Oi, tudo bem?' })]);
    const detail = (await c.get(`/api/assistant/conversations/${r.body.conversationId}`)).body;
    expect(detail.messages.map((m: any) => m.role)).toEqual(['USER', 'ASSISTANT', 'USER', 'ASSISTANT']);
    const other = await newUser();
    expect((await other.get(`/api/assistant/conversations/${r.body.conversationId}`)).body.code)
      .toBe('CONVERSATION_NOT_FOUND');
    expect((await c.del(`/api/assistant/conversations/${r.body.conversationId}`)).status).toBe(204);
    expect((await c.get('/api/assistant/conversations')).body).toEqual([]);
  });

  it('executa ferramentas de leitura com os dados do próprio usuário e devolve a resposta inteira', async () => {
    const c = await newUser();
    await c.post('/api/tasks', { title: 'Pagar luz', plannedDate: today() });
    const thinking = { type: 'thinking', thinking: '', signature: 'assinatura-opaca' };
    await script(
      useTool('t1', 'list_tasks', { view: 'TODAY' }, [thinking]),
      useTool('t2', 'get_agenda', { from: '2026-01-01', to: '2026-03-01' }),
      useTool('t3', 'apagar_tudo', {}),
      text('Você tem 1 tarefa hoje: Pagar luz.'),
    );
    const r = await c.post('/api/assistant/chat', { message: 'O que tenho hoje?' });
    expect(r.body.reply).toMatchObject({ content: 'Você tem 1 tarefa hoje: Pagar luz.',
      toolsUsed: ['list_tasks', 'get_agenda', 'apagar_tudo'] });
    const calls = await claudeCalls();
    expect(calls).toHaveLength(4);
    const second = calls[1].body.messages;
    // A resposta do modelo volta sem alteração (com o bloco de raciocínio) e depois o resultado.
    expect(second[1]).toEqual({ role: 'assistant', content: [thinking,
      { type: 'tool_use', id: 't1', name: 'list_tasks', input: { view: 'TODAY' } }] });
    const result = second[2].content[0];
    expect(result).toMatchObject({ type: 'tool_result', tool_use_id: 't1', is_error: false });
    expect(JSON.parse(result.content)).toEqual([expect.objectContaining({ title: 'Pagar luz', status: 'OPEN' })]);
    expect(calls[2].body.messages[4].content[0]).toMatchObject({ is_error: true,
      content: 'Erro: Intervalo inválido (máximo 31 dias).' });
    expect(calls[3].body.messages[6].content[0]).toMatchObject({ is_error: true,
      content: 'Ferramenta desconhecida: apagar_tudo' });
  });

  it('recusa, corte por tamanho e limite de rodadas de ferramentas', async () => {
    const c = await newUser();
    await script({ content: [], stop_reason: 'refusal' });
    expect((await c.post('/api/assistant/chat', { message: 'x' })).body).toMatchObject({ refused: true,
      reply: { content: 'Não posso ajudar com esse pedido.' } });
    await script({ content: [{ type: 'text', text: 'Parte' }], stop_reason: 'max_tokens' });
    expect((await c.post('/api/assistant/chat', { message: 'x' })).body).toMatchObject({ truncated: true,
      reply: { content: 'Parte\n\n(Resposta cortada pelo limite de tamanho.)' } });
    await script(...Array.from({ length: 9 }, (_, i) => useTool(`r${i}`, 'list_memories', {})));
    const r = await c.post('/api/assistant/chat', { message: 'x' });
    expect(r.body.reply.content).toContain('Parei antes de concluir');
    expect(await claudeCalls()).toHaveLength(11);
  });

  it('valida a mensagem e limita mensagens por hora', async () => {
    const c = await newUser();
    expect((await c.post('/api/assistant/chat', { message: ' ' })).body.errors).toEqual({ message: 'Escreva uma mensagem.' });
    expect((await c.post('/api/assistant/chat', { message: 'x', conversationId: crypto.randomUUID() })).body.code)
      .toBe('CONVERSATION_NOT_FOUND');
    for (let i = 0; i < 6; i++) expect((await c.post('/api/assistant/chat', { message: `m${i}` })).status).toBe(200);
    const over = await c.post('/api/assistant/chat', { message: 'mais uma' });
    expect(over.status).toBe(429);
    expect(over.body.code).toBe('AI_RATE_LIMIT');
  });

  it('falha do provedor vira erro seguro e não deixa conversa vazia', async () => {
    const c = await newUser();
    await script({ status: 429 }, { status: 429 }, { status: 429 });
    const r = await c.post('/api/assistant/chat', { message: 'oi' });
    expect(r.status).toBe(429);
    expect(r.body.code).toBe('AI_PROVIDER_BUSY');
    expect((await c.get('/api/assistant/conversations')).body).toEqual([]);
  });
});

describe('assistente: ações com confirmação', () => {
  it('propõe sem executar; só cria ao confirmar, e uma vez só', async () => {
    const c = await newUser();
    await script(
      useTool('p1', 'propose_task', { title: 'Renovar CNH', plannedDate: '2027-01-10', estimateMinutes: 60 }),
      useTool('p2', 'propose_task', { title: 'a'.repeat(201), estimateMinutes: 0 }),
      useTool('p3', 'propose_memory', { category: 'ROUTINE', content: 'Treina às 6h' }),
      text('Registrei as propostas; confirme no app.'),
    );
    const r = await c.post('/api/assistant/chat', { message: 'Cria a tarefa e lembra do treino' });
    expect(r.body.actions.map((a: any) => [a.kind, a.summary, a.status])).toEqual([
      ['CREATE_TASK', 'Criar tarefa "Renovar CNH" para 2027-01-10', 'PENDING'],
      ['SAVE_MEMORY', 'Lembrar: Treina às 6h', 'PENDING']]);
    const calls = await claudeCalls();
    expect(calls[1].body.messages.at(-1).content[0].content).toContain('Ainda NÃO foi executada');
    expect(calls[2].body.messages.at(-1).content[0]).toMatchObject({ is_error: true,
      content: 'Erro: Estimativa mínima de 1 minuto. Máximo de 200 caracteres.' });
    expect((await c.get('/api/tasks')).body).toEqual([]); // nada criado ainda

    const [task, memory] = r.body.actions;
    const ok = await c.post(`/api/assistant/actions/${task.id}/confirm`);
    expect(ok.body).toMatchObject({ status: 'CONFIRMED', result: 'Tarefa criada: Renovar CNH' });
    expect((await c.get('/api/tasks')).body).toMatchObject([{ title: 'Renovar CNH', plannedDate: '2027-01-10',
      estimateMinutes: 60 }]);
    expect((await c.post(`/api/assistant/actions/${task.id}/confirm`)).body.code).toBe('ACTION_RESOLVED');
    expect((await c.post(`/api/assistant/actions/${memory.id}/reject`)).body.status).toBe('REJECTED');
    expect((await c.get('/api/assistant/memories')).body).toEqual([]);
    expect((await c.get('/api/assistant/actions?status=PENDING')).body).toEqual([]);
    const other = await newUser();
    expect((await other.post(`/api/assistant/actions/${memory.id}/confirm`)).body.code).toBe('ACTION_NOT_FOUND');
  });

  it('planejar tarefa: valida a tarefa e marca FAILED se ela fechou antes da confirmação', async () => {
    const c = await newUser();
    const t = (await c.post('/api/tasks', { title: 'Estudar' })).body;
    const other = await newUser();
    const foreign = (await other.post('/api/tasks', { title: 'Alheia' })).body;
    await script(
      useTool('a', 'propose_plan_task', { taskId: foreign.id, plannedDate: '2027-01-05' }),
      useTool('b', 'propose_plan_task', { taskId: t.id, plannedDate: '2027-01-05' }),
      text('ok'),
    );
    const r = await c.post('/api/assistant/chat', { message: 'planeja' });
    expect((await claudeCalls())[1].body.messages.at(-1).content[0].content).toBe('Erro: Tarefa não encontrada.');
    expect(r.body.actions).toHaveLength(1);
    await c.post(`/api/tasks/${t.id}/complete`);
    const res = await c.post(`/api/assistant/actions/${r.body.actions[0].id}/confirm`);
    expect(res.body).toMatchObject({ status: 'FAILED', result: 'A tarefa não está mais aberta.' });
  });

  it('memórias: CRUD pelo usuário e entram no contexto do modelo', async () => {
    const c = await newUser();
    const m = await c.post('/api/assistant/memories', { category: 'PREFERENCE', content: ' Prefere respostas curtas ' });
    expect(m.status).toBe(201);
    expect(m.body).toMatchObject({ content: 'Prefere respostas curtas', source: 'USER' });
    expect((await c.post('/api/assistant/memories', { category: 'X', content: '' })).body.errors).toEqual({
      category: 'Escolha a categoria.', content: 'Escreva o que deve ser lembrado.' });
    await c.put(`/api/assistant/memories/${m.body.id}`, { category: 'FACT', content: 'Mora em São Paulo' });
    await c.post('/api/assistant/chat', { message: 'oi' });
    expect((await claudeCalls())[0].body.system).toContain('- [FACT] Mora em São Paulo');
    expect((await c.del(`/api/assistant/memories/${m.body.id}`)).status).toBe(204);
    expect((await c.del(`/api/assistant/memories/${m.body.id}`)).body.code).toBe('MEMORY_NOT_FOUND');
    const e = (await c.get('/api/users/me/export')).body.assistant;
    expect(e.conversations).toHaveLength(1);
    expect(e.messages).toHaveLength(2);
  });
});

describe('assistente: Telegram', () => {
  let updateId = 50_000;
  const hook = (update: Record<string, unknown>) => fetch(`${BASE}/api/telegram/webhook`, { method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': SECRET },
    body: JSON.stringify({ update_id: updateId++, ...update }) });
  const say = (chat: number, t: string) => hook({ message: { chat: { id: chat, type: 'private' }, text: t } });
  const tg = async () => (await (await fetch(TG)).json()) as { method: string; body: any }[];

  it('texto livre vai para o assistente, mantém a conversa e propostas viram botões', async () => {
    const c = await newUser();
    const chat = 777_001;
    const code = (await c.post('/api/telegram/pairing-code')).body.code;
    await say(chat, `/start ${code}`);
    await script(useTool('p', 'propose_task', { title: 'Comprar ração' }), text('Proposta criada, confirme abaixo.'));
    await fetch(TG, { method: 'DELETE' });
    await say(chat, 'cria tarefa comprar ração');
    let sent = (await tg()).filter((x) => x.method === 'sendMessage');
    expect(sent.map((x) => x.body.text)).toEqual(['Proposta criada, confirme abaixo.', 'Proposta: Criar tarefa "Comprar ração"']);
    const button = sent[1].body.reply_markup.inline_keyboard[0][0];
    expect(button.text).toBe('Confirmar');

    await fetch(TG, { method: 'DELETE' });
    await hook({ callback_query: { id: 'cb1', data: button.callback_data, message: { chat: { id: chat, type: 'private' } } } });
    sent = await tg();
    expect(sent.find((x) => x.method === 'sendMessage')!.body.text).toBe('Feito: Tarefa criada: Comprar ração');
    expect((await c.get('/api/tasks')).body.map((t: any) => t.title)).toEqual(['Comprar ração']);

    await say(chat, 'e agora?');
    const conv = (await c.get('/api/assistant/conversations')).body;
    expect(conv).toHaveLength(1); // mesma conversa
    await say(chat, '/novaconversa');
    await say(chat, 'outro assunto');
    expect((await c.get('/api/assistant/conversations')).body).toHaveLength(2);
  });
});
