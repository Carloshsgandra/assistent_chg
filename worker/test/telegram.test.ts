import { beforeEach, describe, expect, it } from 'vitest';
import { BASE, newUser, today } from './client';

const MOCK = 'http://127.0.0.1:8798/__calls';
const SECRET = 'segredo-do-webhook-de-teste-123';
let updateId = 1000;
let chatSeq = 5000;

async function calls(): Promise<{ method: string; body: any }[]> {
  return (await fetch(MOCK)).json();
}
async function messages(): Promise<{ text: string; buttons?: any[][] }[]> {
  return (await calls()).filter((c) => c.method === 'sendMessage')
    .map((c) => ({ text: c.body.text, buttons: c.body.reply_markup?.inline_keyboard }));
}

async function hook(update: Record<string, unknown>, secret = SECRET) {
  const r = await fetch(`${BASE}/api/telegram/webhook`, { method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': secret },
    body: JSON.stringify({ update_id: updateId++, ...update }) });
  return r.status;
}
const say = (chatId: number, text: string, type = 'private') =>
  hook({ message: { message_id: 1, chat: { id: chatId, type }, from: { id: chatId, username: 'henrique' }, text } });
const press = (chatId: number, data: string) =>
  hook({ callback_query: { id: `cb${updateId}`, data, message: { message_id: 2, chat: { id: chatId, type: 'private' } } } });

async function linked() {
  const c = await newUser();
  const chat = chatSeq++;
  const code = (await c.post('/api/telegram/pairing-code')).body.code;
  await say(chat, `/start ${code.toLowerCase()}`);
  await fetch(MOCK, { method: 'DELETE' });
  return { c, chat };
}

beforeEach(async () => {
  await fetch(MOCK, { method: 'DELETE' });
});

describe('telegram: vínculo pelo Web App', () => {
  it('gera código, vincula pelo /start, ajusta horário e desvincula', async () => {
    const c = await newUser();
    let s = (await c.get('/api/telegram/status')).body;
    expect(s).toMatchObject({ configured: true, botUsername: 'cg_teste_bot', linked: false, notifyDaily: true,
      dailyHour: 7, assistantAvailable: true });
    const p = await c.post('/api/telegram/pairing-code');
    expect(p.status).toBe(201);
    expect(p.body.code).toMatch(/^[A-HJ-KM-NP-Z2-9]{10}$/);
    expect(p.body.deepLink).toBe(`https://t.me/cg_teste_bot?start=${p.body.code}`);
    expect((await c.put('/api/telegram/settings', { notifyDaily: false, dailyHour: 8 })).body.code)
      .toBe('TELEGRAM_NOT_LINKED');

    const chat = chatSeq++;
    expect(await say(chat, `/start ${p.body.code}`)).toBe(200);
    expect((await messages())[0].text).toContain('Pronto, chat vinculado');
    s = (await c.get('/api/telegram/status')).body;
    expect(s).toMatchObject({ linked: true, username: 'henrique' });
    expect((await c.post('/api/telegram/pairing-code')).body.code).toBe('TELEGRAM_ALREADY_LINKED');

    const bad = await c.put('/api/telegram/settings', { notifyDaily: true, dailyHour: 24 });
    expect(bad.body.errors).toEqual({ dailyHour: 'Hora entre 0 e 23.' });
    expect((await c.put('/api/telegram/settings', { notifyDaily: true, dailyHour: 6 })).body.dailyHour).toBe(6);

    expect((await c.del('/api/telegram/link')).status).toBe(204);
    expect((await c.get('/api/telegram/status')).body.linked).toBe(false);
    await say(chat, '/hoje');
    expect((await messages()).at(-1)!.text).toContain('ainda não está vinculado');
  });

  it('código vale uma vez; erros seguidos bloqueiam o chat por uma hora', async () => {
    const c = await newUser();
    const code = (await c.post('/api/telegram/pairing-code')).body.code;
    const chat = chatSeq++;
    await say(chat, `/start ${code}`);
    const other = chatSeq++;
    await say(other, `/start ${code}`);
    expect((await messages()).at(-1)!.text).toBe('Código inválido ou expirado. Gere outro no Web App.');
    for (let i = 0; i < 4; i++) await say(other, '/start ERRADO1234');
    await say(other, '/start ERRADO1234');
    expect((await messages()).at(-1)!.text).toContain('Muitas tentativas');
  });
});

describe('telegram: webhook', () => {
  it('recusa sem o segredo certo e ignora update repetido', async () => {
    expect(await hook({ message: { chat: { id: 1, type: 'private' }, text: '/hoje' } }, 'errado')).toBe(401);
    const { chat } = await linked();
    const body = JSON.stringify({ update_id: 999_999, message: { chat: { id: chat, type: 'private' }, text: '/ajuda' } });
    const send = () => fetch(`${BASE}/api/telegram/webhook`, { method: 'POST', body,
      headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': SECRET } });
    await send();
    await send();
    expect(await messages()).toHaveLength(1);
  });

  it('só responde em conversa privada e avisa o que não entende', async () => {
    const { chat } = await linked();
    await say(chat, '/hoje', 'group');
    await hook({ message: { chat: { id: chat, type: 'private' }, voice: { file_id: 'v' } } });
    expect((await messages()).map((m) => m.text)).toEqual(['Por segurança, só respondo em conversa privada.',
      'Entendo texto e fotos. Áudio, vídeo e figurinhas ainda não.']);
  });

  it('/nova, /tarefas com botão de concluir, /hoje e /semana', async () => {
    const { c, chat } = await linked();
    await say(chat, '/nova pagar o condomínio');
    expect((await messages())[0].text).toBe('Tarefa criada (sem data): pagar o condomínio');
    const t = (await c.get('/api/tasks')).body[0];
    await c.put(`/api/tasks/${t.id}`, { title: t.title, plannedDate: today(), recurrence: 'DAILY' });

    await fetch(MOCK, { method: 'DELETE' });
    await say(chat, '/tarefas');
    const list = (await messages())[0];
    expect(list.text).toContain('1. pagar o condomínio');
    expect(list.buttons).toEqual([[{ text: '✓ 1', callback_data: `done:${t.id}` }]]);

    await press(chat, `done:${t.id}`);
    const all = await calls();
    expect(all.find((x) => x.method === 'answerCallbackQuery')!.body.text).toBe('Concluída');
    expect((await messages()).at(-1)!.text).toMatch(/^✓ pagar o condomínio\nPróxima ocorrência: \d\d\/\d\d$/);
    expect((await c.get(`/api/tasks/${t.id}`)).body.status).toBe('DONE');

    await press(chat, `done:${t.id}`);
    expect((await calls()).filter((x) => x.method === 'answerCallbackQuery').at(-1)!.body.text)
      .toBe('A tarefa já não está em aberto.');

    await fetch(MOCK, { method: 'DELETE' });
    await say(chat, '/hoje');
    await say(chat, '/semana');
    const [hoje, semana] = await messages();
    expect(hoje.text).toMatch(/^Hoje, \S+ \d\d\/\d\d\n/);
    expect(hoje.text).toContain('Tarefas para hoje: 0'); // a próxima ocorrência ficou para amanhã
    expect(semana.text).toContain('Tarefas concluídas: 1 (anterior: 0)');
    expect(semana.text).toContain('Pago: R$');
  });

  it('/notificacoes, texto livre, comando desconhecido e /sair com confirmação', async () => {
    const { c, chat } = await linked();
    await say(chat, '/notificacoes');
    await say(chat, '/notificacoes 25');
    await say(chat, '/notificacoes 6h');
    await say(chat, '/xyz');
    const texts = (await messages()).map((m) => m.text);
    expect(texts[0]).toBe('Resumo diário desligado.');
    expect(texts[1]).toContain('entre 0 e 23');
    expect(texts[2]).toBe('Resumo diário ligado, às 6h (seu fuso).');
    expect(texts[3]).toContain('Não conheço esse comando');
    expect((await c.get('/api/telegram/status')).body).toMatchObject({ notifyDaily: true, dailyHour: 6 });

    await say(chat, '/sair');
    expect((await messages()).at(-1)!.buttons![0].map((b: any) => b.callback_data)).toEqual(['unlink:yes', 'unlink:no']);
    await press(chat, 'unlink:no');
    expect((await c.get('/api/telegram/status')).body.linked).toBe(true);
    await press(chat, 'unlink:yes');
    expect((await c.get('/api/telegram/status')).body.linked).toBe(false);
  });

  it('não deixa um chat concluir tarefa de outra conta', async () => {
    const a = await linked();
    const b = await newUser();
    const t = (await b.post('/api/tasks', { title: 'segredo' })).body;
    await press(a.chat, `done:${t.id}`);
    expect((await calls()).find((x) => x.method === 'answerCallbackQuery')!.body.text).toBe('Tarefa não encontrada.');
    expect((await b.get(`/api/tasks/${t.id}`)).body.status).toBe('OPEN');
  });
});

describe('telegram: backup', () => {
  it('liga o backup semanal e manda o arquivo com todos os dados quando pedido', async () => {
    const { c, chat } = await linked();
    await c.post('/api/tasks', { title: 'Tarefa do backup' });
    expect((await c.put('/api/telegram/settings', { notifyDaily: true, dailyHour: 7, backupWeekly: true })).body.backupWeekly)
      .toBe(true);
    // Sem backupWeekly no corpo, a escolha fica como está.
    expect((await c.put('/api/telegram/settings', { notifyDaily: true, dailyHour: 8 })).body.backupWeekly).toBe(true);
    expect((await c.post('/api/telegram/backup')).body).toEqual({ sent: true });
    const doc = (await calls()).find((x) => x.method === 'sendDocument');
    expect(doc?.body.multipart).toContain('name="chat_id"');
    expect(doc?.body.multipart).toContain(String(chat));
    expect(doc?.body.multipart).toContain('filename="assistente-cg-');
    expect(doc?.body.multipart).toContain('Tarefa do backup');
    expect((await c.post('/api/telegram/backup')).body.code).toBe('BACKUP_TOO_SOON');
    expect((await (await newUser()).post('/api/telegram/backup')).body.code).toBe('TELEGRAM_NOT_LINKED');
  });
});

describe('telegram: resumo diário (cron)', () => {
  it('envia uma vez no horário escolhido e não repete no mesmo dia', async () => {
    const { c, chat } = await linked();
    const hour = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', hour: 'numeric',
      hourCycle: 'h23' }).format(new Date()));
    await c.put('/api/telegram/settings', { notifyDaily: true, dailyHour: hour });
    await fetch(`${BASE}/__scheduled?cron=*/15+*+*+*+*`);
    await fetch(`${BASE}/__scheduled?cron=*/15+*+*+*+*`);
    const sent = (await calls()).filter((x) => x.method === 'sendMessage' && x.body.chat_id === chat);
    expect(sent).toHaveLength(1);
    expect(sent[0].body.text).toMatch(/^Hoje, /);
  });
});
