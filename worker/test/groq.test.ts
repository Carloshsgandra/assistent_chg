import { beforeEach, describe, expect, it } from 'vitest';
import { newUser, today } from './client';

/** Segundo Worker local, configurado com a Groq falsa (nunca a API real). */
const BASE = 'http://127.0.0.1:8795';
const GROQ = 'http://127.0.0.1:8796';
const TG = 'http://127.0.0.1:8798/__calls';
const SECRET = 'segredo-do-webhook-de-teste-123';
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg==';
let updateId = 900_000;

async function script(...replies: unknown[]) {
  await fetch(`${GROQ}/__script`, { method: 'POST', body: JSON.stringify(replies) });
}
async function groqCalls(): Promise<{ headers: Record<string, string>; body: any }[]> {
  return (await fetch(`${GROQ}/__calls`)).json();
}
const answer = (t: string, finish = 'stop') => ({ message: { role: 'assistant', content: t }, finish_reason: finish });
const toolCall = (id: string, name: string, args: string) => ({ finish_reason: 'tool_calls',
  message: { role: 'assistant', content: null, tool_calls: [{ id, type: 'function', function: { name, arguments: args } }] } });

beforeEach(async () => {
  await fetch(`${GROQ}/__calls`, { method: 'DELETE' });
  await fetch(TG, { method: 'DELETE' });
});

describe('assistente com a Groq', () => {
  it('usa a Groq quando GROQ_API_KEY existe e executa ferramentas no formato de chat completions', async () => {
    const c = await newUser('Teste', BASE);
    expect((await c.get('/api/assistant/status')).body).toEqual({ configured: true, model: 'openai/gpt-oss-120b',
      provider: 'Groq', images: true, maxMessagesPerHour: 6 });
    await c.post('/api/health/workouts', { kind: 'WALK', minutes: 40 });
    await script(toolCall('call_1', 'get_health', '{}'), answer('Você caminhou **40 min** esta semana.'));
    const r = await c.post('/api/assistant/chat', { message: 'Como está minha saúde?' });
    expect(r.status).toBe(200);
    expect(r.body.reply).toMatchObject({ content: 'Você caminhou **40 min** esta semana.', toolsUsed: ['get_health'] });

    const [first, second] = await groqCalls();
    expect(first.headers.authorization).toBe('present');
    expect(first.body).toMatchObject({ model: 'openai/gpt-oss-120b', tool_choice: 'auto' });
    expect(first.body.messages[0].role).toBe('system');
    expect(first.body.messages[0].content).toContain(today());
    expect(first.body.messages.at(-1)).toEqual({ role: 'user', content: 'Como está minha saúde?' });
    expect(first.body.tools.map((t: any) => t.function.name)).toContain('get_health');
    expect(first.body.tools[0]).toMatchObject({ type: 'function', function: { parameters: { type: 'object' } } });
    // A segunda chamada leva o pedido da ferramenta e o resultado, ligado pelo id.
    const tail = second.body.messages.slice(-2);
    expect(tail[0]).toMatchObject({ role: 'assistant', tool_calls: [{ id: 'call_1' }] });
    expect(tail[1]).toMatchObject({ role: 'tool', tool_call_id: 'call_1' });
    expect(JSON.parse(tail[1].content).workoutsThisWeek).toBe(1);
  });

  it('argumento malformado volta como erro para o modelo, sem derrubar a conversa', async () => {
    const c = await newUser('Teste', BASE);
    await script(toolCall('call_x', 'list_tasks', '{view:'), answer('Não consegui listar.'));
    const r = await c.post('/api/assistant/chat', { message: 'Liste' });
    expect(r.status).toBe(200);
    expect((await groqCalls())[1].body.messages.at(-1)).toMatchObject({ role: 'tool', content: 'Entrada inválida (JSON malformado).' });
  });

  it('manda imagem ao modelo de visão e guarda só a marcação no histórico', async () => {
    const c = await newUser('Teste', BASE);
    await script(answer('Vejo um ponto.'));
    const r = await c.post('/api/assistant/chat', { image: PNG });
    expect(r.status).toBe(200);
    const body = (await groqCalls())[0].body;
    expect(body.model).toBe('qwen/qwen3.8-27b');
    expect(body.messages.at(-1).content).toEqual([
      { type: 'text', text: expect.stringContaining('O que você vê nesta imagem?') },
      { type: 'image_url', image_url: { url: PNG } }]);
    const detail = (await c.get(`/api/assistant/conversations/${r.body.conversationId}`)).body;
    expect(detail.messages[0].content).toMatch(/\[imagem enviada\]$/);
    expect(JSON.stringify(detail)).not.toContain('iVBOR');

    const bad = await c.post('/api/assistant/chat', { message: 'x', image: 'data:text/html;base64,PGgxPg==' });
    expect(bad.status).toBe(400);
    expect(bad.body.errors.image).toContain('Imagem inválida');
    expect((await c.post('/api/assistant/chat', {})).body.errors.message).toBe('Escreva uma mensagem.');
  });

  it('limite gratuito da Groq vira 429 legível e a conversa vazia não fica salva', async () => {
    const c = await newUser('Teste', BASE);
    await script({ status: 429 });
    const r = await c.post('/api/assistant/chat', { message: 'Oi' });
    expect(r.status).toBe(429);
    expect(r.body.code).toBe('AI_PROVIDER_BUSY');
    expect((await c.get('/api/assistant/conversations')).body).toEqual([]);
  });

  it('modelo desligado na Groq vira mensagem clara; pensamento <think> não chega ao usuário; revisão como ferramenta', async () => {
    const c = await newUser('Teste', BASE);
    // Sem nenhum modelo alternativo ativo, o erro chega claro ao usuário.
    await fetch(`${GROQ}/__models`, { method: 'POST', body: '[]' });
    await script({ status: 404, code: 'model_not_found' });
    const r = await c.post('/api/assistant/chat', { message: 'Oi' });
    await fetch(`${GROQ}/__models`, { method: 'DELETE' });
    expect(r.status).toBe(502);
    expect(r.body).toMatchObject({ code: 'AI_MODEL_UNAVAILABLE' });
    expect(r.body.detail).toContain('openai/gpt-oss-120b');

    await script(toolCall('call_r', 'get_review', '{"period":"WEEK"}'),
      answer('<think>vou analisar</think>\nSemana tranquila.'));
    const ok = await c.post('/api/assistant/chat', { message: 'Analise minha semana' });
    expect(ok.status).toBe(200);
    expect(ok.body.reply).toMatchObject({ content: 'Semana tranquila.', toolsUsed: ['get_review'] });
    const result = JSON.parse((await groqCalls())[2].body.messages.at(-1).content);
    expect(result).toHaveProperty('from');
  });

  it('modelo que sai do ar é trocado sozinho e volta quando o configurado reaparece', async () => {
    const c = await newUser('Teste', BASE);
    const only = (ids: string[]) => fetch(`${GROQ}/__models`, { method: 'POST',
      body: JSON.stringify(ids.map((id) => ({ id, active: true, context_window: 131072 }))) });
    await only(['openai/gpt-oss-20b', 'whisper-large-v3']);
    await script({ status: 404, code: 'model_decommissioned' }, answer('Oi! Tudo certo.'));
    const r = await c.post('/api/assistant/chat', { message: 'Oi' });
    expect(r.status).toBe(200);
    expect(r.body.reply.content).toBe('Oi! Tudo certo.');
    const [failed, retried] = await groqCalls();
    expect(failed.body.model).toBe('openai/gpt-oss-120b');
    expect(retried.body.model).toBe('openai/gpt-oss-20b');
    expect((await c.get('/api/assistant/status')).body.model).toBe('openai/gpt-oss-20b');
    const s = (await c.get('/api/system/status')).body;
    expect(s.ai).toMatchObject({ model: 'openai/gpt-oss-20b', configuredModel: 'openai/gpt-oss-120b', autoSwitched: true });

    // A verificação de hora em hora volta ao configurado quando ele está ativo de novo.
    await fetch(`${GROQ}/__models`, { method: 'DELETE' });
    await fetch(`${BASE}/__scheduled?cron=0+*+*+*+*`);
    expect((await c.get('/api/assistant/status')).body.model).toBe('openai/gpt-oss-120b');
    const after = (await c.get('/api/system/status')).body;
    expect(after.ai).toMatchObject({ autoSwitched: false });
    expect(after.ai.checkedAt).toBeTruthy();
  });

  it('Telegram: foto com legenda vai para a IA e a resposta sai formatada', async () => {
    const c = await newUser('Teste', BASE);
    const chat = 770_001 + Math.floor(Math.random() * 1000);
    const hook = (update: Record<string, unknown>) => fetch(`${BASE}/api/telegram/webhook`, { method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': SECRET },
      body: JSON.stringify({ update_id: updateId++, ...update }) });
    const code = (await c.post('/api/telegram/pairing-code')).body.code;
    await hook({ message: { chat: { id: chat, type: 'private' }, text: `/start ${code}` } });
    await fetch(TG, { method: 'DELETE' });

    await script(answer('**Prato** equilibrado:\n- arroz\n- feijão <3'));
    await hook({ message: { chat: { id: chat, type: 'private' }, caption: 'Meu almoço',
      photo: [{ file_id: 'p_small', file_size: 5 }, { file_id: 'p_big', file_size: 10 }] } });
    const body = (await groqCalls())[0].body;
    expect(body.model).toBe('qwen/qwen3.8-27b');
    expect(body.messages.at(-1).content[0]).toEqual({ type: 'text', text: 'Meu almoço' });
    expect(body.messages.at(-1).content[1].image_url.url)
      .toBe(`data:image/jpeg;base64,${Buffer.from('foto-falsa').toString('base64')}`);
    const tg = (await (await fetch(TG)).json()) as { method: string; body: any }[];
    expect(tg.find((x) => x.method === 'getFile')?.body).toEqual({ file_id: 'p_big' });
    const reply = tg.filter((x) => x.method === 'sendMessage').at(-1)!.body;
    expect(reply).toMatchObject({ chat_id: chat, parse_mode: 'HTML',
      text: '<b>Prato</b> equilibrado:\n• arroz\n• feijão &lt;3' });

    // Figurinha/áudio: avisa o que entende.
    await fetch(TG, { method: 'DELETE' });
    await hook({ message: { chat: { id: chat, type: 'private' }, sticker: { file_id: 's' } } });
    const tg2 = (await (await fetch(TG)).json()) as { method: string; body: any }[];
    expect(tg2.at(-1)!.body.text).toContain('Entendo texto e fotos');
  });
});
