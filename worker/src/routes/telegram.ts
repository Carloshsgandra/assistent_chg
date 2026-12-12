import { Hono } from 'hono';
import type { Env } from '../lib/http';
import { ApiError, json, newId, noContent, nowIso, readJson } from '../lib/http';
import { equalBytes, sha256Hex } from '../lib/crypto';
import { addDays, todayIn } from '../lib/dates';
import { fromCents } from '../lib/money';
import { Validator } from '../lib/validation';
import { requireAuth } from './auth';
import { assistantStatus, chat, confirmAction, type ActionResponse, type ChatImage, MAX_IMAGE_BASE64, rejectAction }
  from './assistant';
import { dashboard } from './dashboard';
import { completeTask, createTask, listTasks, type TaskResponse } from './tasks';

type App = Hono<{ Bindings: Env; Variables: { userId: string } }>;

/**
 * Telegram por webhook: o Telegram chama POST /api/telegram/webhook a cada mensagem, sem servidor ligado o tempo
 * todo. Só chats privados vinculados acessam dados, e o texto das mensagens nunca é logado.
 */

export const MAX_TEXT = 4000;
const MAX_PAIRING_FAILURES = 5;
const PAIRING_TTL_MS = 10 * 60_000;
/** Se o horário do resumo passou há mais que isso (servidor fora, cron atrasado), pula o dia. */
export const GRACE_HOURS = 3;
/** Sem 0/O/1/I/L para facilitar a digitação manual. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 10;

export const HELP = `Comandos:
/hoje — resumo do dia
/tarefas — tarefas de hoje e atrasadas (com botão para concluir)
/nova <texto> — cria uma tarefa sem data
/semana — resumo da semana
/notificacoes — liga/desliga o resumo diário (/notificacoes 7 muda o horário)
/novaconversa — começa outra conversa com o assistente
/sair — desvincula este chat
Qualquer outro texto vai para o assistente (se estiver ativo). Você também pode mandar uma foto, com ou sem legenda.`;

/** Fotos maiores que isso não são baixadas (o Telegram comprime fotos; arquivos de imagem podem ser grandes). */
const MAX_PHOTO_BYTES = Math.floor((MAX_IMAGE_BASE64 * 3) / 4);

interface LinkRow {
  id: string; user_id: string; chat_id: number; username: string | null; notify_daily: number; daily_hour: number;
  last_digest_on: string | null; created_at: string; conversation_id: string | null; backup_weekly: number;
}
interface Button { text: string; callback_data: string }

// ---------- Cliente da API do Telegram ----------

function configured(env: Env): boolean {
  return !!env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_BOT_TOKEN.trim() !== '';
}

async function call(env: Env, method: string, body: Record<string, unknown>): Promise<any> {
  const base = env.TELEGRAM_API_BASE || 'https://api.telegram.org';
  const r = await fetch(`${base}/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const data = await r.json<any>().catch(() => null);
  // Nunca loga a URL (tem o token) nem o texto enviado.
  if (!r.ok || !data?.ok) throw new Error(`Telegram ${method} falhou (HTTP ${r.status})`);
  return data.result;
}

/** Arquivo no chat (backup). Multipart, como a API do Telegram exige para envio de arquivo. */
export async function sendDocument(env: Env, chatId: number, filename: string, bytes: Uint8Array, caption: string) {
  const base = env.TELEGRAM_API_BASE || 'https://api.telegram.org';
  const form = new FormData();
  form.append('chat_id', String(chatId));
  form.append('caption', caption);
  form.append('document', new Blob([bytes], { type: 'application/json' }), filename);
  const r = await fetch(`${base}/bot${env.TELEGRAM_BOT_TOKEN}/sendDocument`, { method: 'POST', body: form });
  const data = await r.json<any>().catch(() => null);
  if (!r.ok || !data?.ok) throw new Error(`Telegram sendDocument falhou (HTTP ${r.status})`);
}

export async function sendMessage(env: Env, chatId: number, text: string, buttons?: Button[][]) {
  const body: Record<string, unknown> = { chat_id: chatId, text };
  if (buttons?.length) body.reply_markup = { inline_keyboard: buttons };
  await call(env, 'sendMessage', body);
}

/**
 * Converte o Markdown simples das respostas da IA (negrito, itálico, código, títulos, listas) para o HTML aceito
 * pelo Telegram. Sem isso os asteriscos aparecem crus na conversa.
 */
export function markdownToTelegramHtml(md: string): string {
  const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const blocks: string[] = [];
  let s = md.replace(/```[a-zA-Z0-9_-]*\n?([\s\S]*?)```/g, (_m, code: string) => {
    blocks.push(`<pre>${esc(code.replace(/\n$/, ''))}</pre>`);
    return `\u0000${blocks.length - 1}\u0000`;
  });
  s = esc(s)
    .replace(/`([^`\n]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*\n]+?)\*\*/g, '<b>$1</b>')
    .replace(/__([^_\n]+?)__/g, '<b>$1</b>')
    .replace(/(^|[\s(])\*([^*\s][^*\n]*?)\*(?=[\s).,;:!?]|$)/gm, '$1<i>$2</i>')
    .replace(/^#{1,6}\s+(.+)$/gm, '<b>$1</b>')
    .replace(/^(\s*)[*-]\s+/gm, '$1• ');
  return s.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => blocks[Number(i)]);
}

/** Resposta da IA formatada; se o Telegram recusar o HTML, manda o texto puro. */
async function sendFormatted(env: Env, chatId: number, text: string) {
  try {
    await call(env, 'sendMessage', { chat_id: chatId, text: markdownToTelegramHtml(text), parse_mode: 'HTML' });
  } catch {
    await sendMessage(env, chatId, text);
  }
}

/** Codifica bytes em base64 sem estourar a pilha (String.fromCharCode em blocos). */
export function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Baixa uma foto do Telegram. Devolve null (com aviso já enviado) se for grande demais ou de tipo não aceito. */
async function downloadPhoto(env: Env, chatId: number, fileId: string, mime: string): Promise<ChatImage | null> {
  const file = await call(env, 'getFile', { file_id: fileId });
  if (!file?.file_path || (file.file_size ?? 0) > MAX_PHOTO_BYTES) {
    await sendMessage(env, chatId, 'Imagem grande demais. Mande como foto (comprimida), não como arquivo.');
    return null;
  }
  const base = env.TELEGRAM_API_BASE || 'https://api.telegram.org';
  const r = await fetch(`${base}/file/bot${env.TELEGRAM_BOT_TOKEN}/${file.file_path}`);
  if (!r.ok) throw new Error(`Telegram: download da foto falhou (HTTP ${r.status})`);
  const bytes = new Uint8Array(await r.arrayBuffer());
  if (bytes.length > MAX_PHOTO_BYTES) {
    await sendMessage(env, chatId, 'Imagem grande demais. Mande como foto (comprimida), não como arquivo.');
    return null;
  }
  return { mediaType: mime as ChatImage['mediaType'], data: toBase64(bytes) };
}

/** Foto da mensagem: a maior versão de m.photo, ou um arquivo de imagem (JPG, PNG, WebP). */
function photoOf(m: any): { fileId: string; mime: string } | null {
  if (Array.isArray(m.photo) && m.photo.length) {
    const sizes = [...m.photo].sort((a, b) => (a.file_size ?? 0) - (b.file_size ?? 0));
    const fit = sizes.filter((p) => (p.file_size ?? 0) <= MAX_PHOTO_BYTES);
    const best = fit.length ? fit[fit.length - 1] : sizes[0];
    return { fileId: best.file_id, mime: 'image/jpeg' };
  }
  const doc = m.document;
  if (doc?.file_id && ['image/jpeg', 'image/png', 'image/webp'].includes(doc.mime_type)) {
    return { fileId: doc.file_id, mime: doc.mime_type };
  }
  return null;
}

async function answerCallback(env: Env, id: string, text: string) {
  await call(env, 'answerCallbackQuery', { callback_query_id: id, text });
}

let cachedBot: { token: string; username: string | null } | null = null;

/** @username do bot (getMe), guardado em memória enquanto a instância do Worker viver. */
async function botUsername(env: Env): Promise<string | null> {
  if (!configured(env)) return null;
  if (cachedBot && cachedBot.token === env.TELEGRAM_BOT_TOKEN) return cachedBot.username;
  try {
    const me = await call(env, 'getMe', {});
    const username: string | null = me?.username ?? null;
    cachedBot = { token: env.TELEGRAM_BOT_TOKEN!, username };
    return username;
  } catch {
    return null;
  }
}

// ---------- Vínculo (lado do Web App) ----------

async function linkOfUser(db: D1Database, userId: string) {
  return db.prepare('SELECT * FROM telegram_links WHERE user_id = ?').bind(userId).first<LinkRow>();
}
async function linkOfChat(db: D1Database, chatId: number) {
  return db.prepare('SELECT * FROM telegram_links WHERE chat_id = ?').bind(chatId).first<LinkRow>();
}

async function status(env: Env, userId: string) {
  const link = await linkOfUser(env.DB, userId);
  const bot = await botUsername(env);
  return {
    configured: configured(env), botUsername: bot, linked: !!link, username: link?.username ?? null,
    linkedAt: link?.created_at ?? null, notifyDaily: link ? link.notify_daily === 1 : true,
    dailyHour: link?.daily_hour ?? 7, backupWeekly: link ? link.backup_weekly === 1 : false,
    assistantAvailable: assistantStatus(env).configured,
  };
}

function randomCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  // 256 não é múltiplo de 31: descarta bytes altos para não enviesar o sorteio.
  let out = '';
  let pool = bytes;
  let i = 0;
  while (out.length < CODE_LENGTH) {
    if (i >= pool.length) {
      pool = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
      i = 0;
    }
    const b = pool[i++];
    if (b < 248) out += ALPHABET[b % ALPHABET.length];
  }
  return out;
}

async function setSettings(db: D1Database, userId: string, notify: boolean, hour: number, backup: boolean | null) {
  await db.prepare(`UPDATE telegram_links SET notify_daily = ?, daily_hour = ?, backup_weekly = COALESCE(?, backup_weekly),
    updated_at = ? WHERE user_id = ?`).bind(notify ? 1 : 0, hour, backup === null ? null : backup ? 1 : 0, nowIso(), userId).run();
}

async function unlink(db: D1Database, userId: string) {
  await db.batch([
    db.prepare('DELETE FROM telegram_links WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM telegram_pairing_codes WHERE user_id = ?').bind(userId),
  ]);
}

/** Consome um código. Devolve o id do usuário vinculado, ou null se inválido, vencido ou já vinculado. */
async function pair(db: D1Database, rawCode: string, chatId: number, username: string | null): Promise<string | null> {
  if (!rawCode.trim() || await linkOfChat(db, chatId)) return null;
  const hash = await sha256Hex(rawCode.trim().toUpperCase());
  const code = await db.prepare('SELECT * FROM telegram_pairing_codes WHERE code_hash = ?').bind(hash)
    .first<{ id: string; user_id: string; expires_at: string }>();
  if (!code) return null;
  // Apaga antes de usar: uso único mesmo se duas mensagens chegarem juntas.
  const del = await db.prepare('DELETE FROM telegram_pairing_codes WHERE id = ?').bind(code.id).run();
  if (del.meta.changes !== 1) return null;
  if (code.expires_at < nowIso() || await linkOfUser(db, code.user_id)) return null;
  const now = nowIso();
  try {
    await db.prepare(
      `INSERT INTO telegram_links (id, user_id, chat_id, username, notify_daily, daily_hour, created_at, updated_at)
       VALUES (?,?,?,?,1,7,?,?)`,
    ).bind(newId(), code.user_id, chatId, username, now, now).run();
  } catch {
    return null; // corrida: a conta ou o chat foram vinculados no meio
  }
  return code.user_id;
}

export function registerTelegramRoutes(app: App) {
  app.get('/api/telegram/status', requireAuth, async (c) => json(await status(c.env, c.get('userId'))));

  /** Gera um código novo (invalida os anteriores). */
  app.post('/api/telegram/pairing-code', requireAuth, async (c) => {
    const userId = c.get('userId');
    if (!configured(c.env)) {
      throw new ApiError(503, 'TELEGRAM_NOT_CONFIGURED',
        'A integração com o Telegram não está configurada no servidor (TELEGRAM_BOT_TOKEN).');
    }
    if (await linkOfUser(c.env.DB, userId)) {
      throw ApiError.conflict('TELEGRAM_ALREADY_LINKED', 'Esta conta já está vinculada. Desvincule antes.');
    }
    const code = randomCode();
    const expiresAt = new Date(Date.now() + PAIRING_TTL_MS).toISOString();
    await c.env.DB.batch([
      c.env.DB.prepare('DELETE FROM telegram_pairing_codes WHERE user_id = ?').bind(userId),
      c.env.DB.prepare(
        'INSERT INTO telegram_pairing_codes (id, user_id, code_hash, expires_at, created_at) VALUES (?,?,?,?,?)',
      ).bind(newId(), userId, await sha256Hex(code), expiresAt, nowIso()),
    ]);
    const bot = await botUsername(c.env);
    return json({ code, expiresAt, deepLink: bot ? `https://t.me/${bot}?start=${code}` : null }, 201);
  });

  app.put('/api/telegram/settings', requireAuth, async (c) => {
    const body = (await readJson(c) ?? {}) as Record<string, unknown>;
    const v = Validator.of(body);
    const notifyDaily = v.bool('notifyDaily');
    const dailyHour = v.int('dailyHour', { min: 0, max: 23, msg: 'Hora entre 0 e 23.' }) ?? 0;
    const backupWeekly = body.backupWeekly === undefined ? null : v.bool('backupWeekly');
    v.done();
    if (!await linkOfUser(c.env.DB, c.get('userId'))) {
      throw ApiError.notFound('TELEGRAM_NOT_LINKED', 'Nenhum Telegram vinculado.');
    }
    await setSettings(c.env.DB, c.get('userId'), notifyDaily, dailyHour, backupWeekly);
    return json(await status(c.env, c.get('userId')));
  });

  app.delete('/api/telegram/link', requireAuth, async (c) => {
    if (!await linkOfUser(c.env.DB, c.get('userId'))) {
      throw ApiError.notFound('TELEGRAM_NOT_LINKED', 'Nenhum Telegram vinculado.');
    }
    await unlink(c.env.DB, c.get('userId'));
    return noContent();
  });

  /**
   * Webhook. Só aceita chamadas com o segredo combinado no setWebhook. Responde 200 mesmo em erro de
   * processamento, para o Telegram não reenviar a mesma mensagem em loop.
   */
  app.post('/api/telegram/webhook', async (c) => {
    const expected = c.env.TELEGRAM_WEBHOOK_SECRET ?? '';
    const got = c.req.header('X-Telegram-Bot-Api-Secret-Token') ?? '';
    const enc = new TextEncoder();
    if (!configured(c.env) || expected.length < 16 || !equalBytes(enc.encode(got), enc.encode(expected))) {
      throw ApiError.unauthorized('UNAUTHORIZED', 'Não autorizado.');
    }
    const update = await readJson(c) as any;
    const updateId = Number(update?.update_id);
    if (!Number.isSafeInteger(updateId)) return json({ ok: true });
    // Reenvio do mesmo update (o Telegram repete se a resposta atrasar): processa uma vez só.
    const fresh = await c.env.DB.prepare('INSERT OR IGNORE INTO telegram_updates (update_id, received_at) VALUES (?, ?)')
      .bind(updateId, nowIso()).run();
    if (fresh.meta.changes !== 1) return json({ ok: true });
    await handleUpdate(c.env, update);
    return json({ ok: true });
  });
}

// ---------- Bot ----------

export function commandOf(text: string): string {
  if (!text.startsWith('/')) return '';
  const first = text.split(/\s+/, 1)[0].toLowerCase();
  const at = first.indexOf('@'); // /hoje@MeuBot
  return at > 0 ? first.slice(0, at) : first;
}

export function argOf(text: string): string {
  const m = /^\S+\s+([\s\S]*)$/.exec(text);
  return text.startsWith('/') && m ? m[1].trim() : '';
}

const ddmm = (d: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : '—');
const brl = (cents: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(fromCents(cents));

async function handleUpdate(env: Env, update: any) {
  const message = update.message;
  const callback = update.callback_query;
  const chatId: number | undefined = message?.chat?.id ?? callback?.message?.chat?.id;
  try {
    if (message) await onMessage(env, message);
    else if (callback) await onCallback(env, callback);
  } catch (err) {
    // Só o tipo do erro: nunca o texto da mensagem.
    console.error(`Telegram: erro ao processar update ${update.update_id} (${(err as Error)?.name})`);
    if (chatId !== undefined) {
      await sendMessage(env, chatId, 'Algo deu errado do meu lado. Tente de novo em instantes.').catch(() => {});
    }
  }
}

async function onMessage(env: Env, m: any) {
  const chatId: number = m.chat.id;
  if (m.chat.type !== 'private') {
    await sendMessage(env, chatId, 'Por segurança, só respondo em conversa privada.');
    return;
  }
  const text = typeof m.text === 'string' ? m.text.trim() : typeof m.caption === 'string' ? m.caption.trim() : '';
  const photo = photoOf(m);
  if (!text && !photo) {
    await sendMessage(env, chatId, 'Entendo texto e fotos. Áudio, vídeo e figurinhas ainda não.');
    return;
  }
  const command = photo ? '' : commandOf(text);
  const arg = argOf(text);
  const link = await linkOfChat(env.DB, chatId);
  if (!link) {
    await onUnlinked(env, chatId, m.from?.username ?? null, command, arg);
    return;
  }
  const userId = link.user_id;
  if (photo) {
    if (!assistantStatus(env).configured) {
      await sendMessage(env, chatId, 'O assistente com IA não está ativo neste servidor, então não consigo ver fotos.');
      return;
    }
    await call(env, 'sendChatAction', { chat_id: chatId, action: 'typing' }).catch(() => {});
    const image = await downloadPhoto(env, chatId, photo.fileId, photo.mime);
    if (image) await ask(env, chatId, link, text, image);
    return;
  }
  switch (command) {
    case '/start':
    case '/ajuda':
    case '/help':
      await sendMessage(env, chatId, `Chat vinculado.\n\n${HELP}`);
      return;
    case '/hoje':
      await sendMessage(env, chatId, await todayText(env, userId));
      return;
    case '/tarefas':
      await sendTasks(env, chatId, userId);
      return;
    case '/nova':
      await newTask(env, chatId, userId, arg);
      return;
    case '/semana':
      await sendMessage(env, chatId, await weekText(env, userId));
      return;
    case '/notificacoes':
      await notifications(env, chatId, link, arg);
      return;
    case '/novaconversa':
      await env.DB.prepare('UPDATE telegram_links SET conversation_id = NULL WHERE id = ?').bind(link.id).run();
      await sendMessage(env, chatId, 'Pronto: a próxima mensagem começa uma conversa nova.');
      return;
    case '/sair':
      await sendMessage(env, chatId, 'Desvincular este chat da sua conta?', [[
        { text: 'Sim, desvincular', callback_data: 'unlink:yes' }, { text: 'Cancelar', callback_data: 'unlink:no' }]]);
      return;
    default:
      if (command) await sendMessage(env, chatId, `Não conheço esse comando.\n\n${HELP}`);
      else await ask(env, chatId, link, text);
  }
}

async function onUnlinked(env: Env, chatId: number, username: string | null, command: string, arg: string) {
  if (command !== '/start' || !arg) {
    await sendMessage(env, chatId,
      'Este chat ainda não está vinculado.\nNo Web App, abra Configurações › Telegram, gere um código e envie aqui: /start CÓDIGO');
    return;
  }
  const since = new Date(Date.now() - 3_600_000).toISOString();
  const fails = await env.DB.prepare('SELECT COUNT(*) AS n FROM telegram_pairing_failures WHERE chat_id = ? AND at >= ?')
    .bind(chatId, since).first<{ n: number }>();
  if ((fails?.n ?? 0) >= MAX_PAIRING_FAILURES) {
    await sendMessage(env, chatId, 'Muitas tentativas. Aguarde uma hora e gere um código novo.');
    return;
  }
  const userId = await pair(env.DB, arg, chatId, username);
  if (!userId) {
    await env.DB.prepare('INSERT INTO telegram_pairing_failures (chat_id, at) VALUES (?, ?)').bind(chatId, nowIso()).run();
    await sendMessage(env, chatId, 'Código inválido ou expirado. Gere outro no Web App.');
    return;
  }
  await env.DB.prepare('DELETE FROM telegram_pairing_failures WHERE chat_id = ?').bind(chatId).run();
  console.log('Telegram: chat vinculado a uma conta');
  await sendMessage(env, chatId, `Pronto, chat vinculado à sua conta do Assistente CG.\n\n${HELP}`);
}

async function onCallback(env: Env, cb: any) {
  const chatId: number = cb.message?.chat?.id;
  const link = chatId === undefined ? null : await linkOfChat(env.DB, chatId);
  if (!link) {
    await answerCallback(env, cb.id, 'Chat não vinculado.');
    return;
  }
  const parts = String(cb.data ?? '').split(':');
  if (parts[0] === 'done' && parts[1]) {
    try {
      const today = todayIn(await timezoneOf(env, link.user_id));
      const r = await completeTask(env.DB, link.user_id, parts[1].toLowerCase(), today);
      await answerCallback(env, cb.id, 'Concluída');
      const next = r.next ? `\nPróxima ocorrência: ${ddmm(r.next.dueDate ?? r.next.plannedDate)}` : '';
      await sendMessage(env, chatId, `✓ ${r.task.title}${next}`);
    } catch (err) {
      if (!(err instanceof ApiError)) throw err;
      await answerCallback(env, cb.id, err.message.slice(0, 180));
    }
    return;
  }
  if (parts[0] === 'act' && (parts[1] === 'ok' || parts[1] === 'no') && parts[2]) {
    try {
      const id = parts[2].toLowerCase();
      const a = parts[1] === 'ok' ? await confirmAction(env, link.user_id, id) : await rejectAction(env, link.user_id, id);
      await answerCallback(env, cb.id, parts[1] === 'ok' ? 'Confirmado' : 'Recusado');
      const outcome = a.status === 'CONFIRMED' ? `Feito: ${a.result ?? a.summary}`
        : a.status === 'REJECTED' ? `Recusado: ${a.summary}`
          : a.status === 'FAILED' ? `Não deu certo: ${a.result}` : a.summary;
      await sendMessage(env, chatId, outcome);
    } catch (err) {
      if (!(err instanceof ApiError)) throw err;
      await answerCallback(env, cb.id, err.message.slice(0, 180));
    }
    return;
  }
  if (parts[0] === 'unlink') {
    if (parts[1] === 'yes') {
      await unlink(env.DB, link.user_id);
      await answerCallback(env, cb.id, 'Desvinculado');
      await sendMessage(env, chatId, 'Chat desvinculado. Nenhum dado seu é acessível por aqui agora.');
    } else {
      await answerCallback(env, cb.id, 'Cancelado');
    }
    return;
  }
  await answerCallback(env, cb.id, 'Botão desconhecido.');
}

async function ask(env: Env, chatId: number, link: LinkRow, text: string, image: ChatImage | null = null) {
  if (!assistantStatus(env).configured) {
    await sendMessage(env, chatId, `O assistente com IA não está ativo neste servidor. Use os comandos:\n\n${HELP}`);
    return;
  }
  if (text.length > MAX_TEXT) {
    await sendMessage(env, chatId, `Mensagem longa demais (máximo de ${MAX_TEXT} caracteres).`);
    return;
  }
  await call(env, 'sendChatAction', { chat_id: chatId, action: 'typing' }).catch(() => {});
  let r;
  try {
    try {
      r = await chat(env, link.user_id, link.conversation_id, text, image);
    } catch (err) {
      // A conversa foi apagada no Web App: começa outra.
      if (!(err instanceof ApiError) || err.code !== 'CONVERSATION_NOT_FOUND') throw err;
      r = await chat(env, link.user_id, null, text, image);
    }
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    await sendMessage(env, chatId, err.message);
    return;
  }
  await env.DB.prepare('UPDATE telegram_links SET conversation_id = ? WHERE id = ?').bind(r.conversationId, link.id).run();
  for (const part of splitLong(r.reply.content)) await sendFormatted(env, chatId, part);
  for (const a of r.actions as ActionResponse[]) {
    await sendMessage(env, chatId, `Proposta: ${a.summary}`, [[
      { text: 'Confirmar', callback_data: `act:ok:${a.id}` }, { text: 'Recusar', callback_data: `act:no:${a.id}` }]]);
  }
}

/** Divide textos longos em mensagens de até 4000 caracteres, de preferência em quebras de linha. */
export function splitLong(text: string): string[] {
  let rest = text.trim() === '' ? '(sem resposta)' : text;
  const out: string[] = [];
  while (rest.length > MAX_TEXT) {
    let at = rest.lastIndexOf('\n', MAX_TEXT);
    if (at < MAX_TEXT / 2) at = MAX_TEXT;
    out.push(rest.slice(0, at));
    rest = rest.slice(at).trimStart();
  }
  out.push(rest);
  return out;
}

async function timezoneOf(env: Env, userId: string): Promise<string> {
  const u = await env.DB.prepare('SELECT timezone FROM users WHERE id = ?').bind(userId).first<{ timezone: string }>();
  return u?.timezone ?? 'America/Sao_Paulo';
}

async function sendTasks(env: Env, chatId: number, userId: string) {
  const today = todayIn(await timezoneOf(env, userId));
  const seen = new Set<string>();
  const list: TaskResponse[] = [];
  for (const t of [...await listTasks(env.DB, userId, today, 'OVERDUE', null),
    ...await listTasks(env.DB, userId, today, 'TODAY', null)]) {
    if (!seen.has(t.id) && list.length < 10) {
      seen.add(t.id);
      list.push(t);
    }
  }
  if (list.length === 0) {
    await sendMessage(env, chatId, 'Nenhuma tarefa aberta para hoje nem atrasada.');
    return;
  }
  let text = 'Tarefas de hoje e atrasadas:\n';
  const rows: Button[][] = [];
  list.forEach((t, i) => {
    text += `\n${i + 1}. ${t.title}`;
    if (t.overdue) text += ` (atrasada, prazo ${ddmm(t.dueDate)})`;
    if (i % 5 === 0) rows.push([]);
    rows[rows.length - 1].push({ text: `✓ ${i + 1}`, callback_data: `done:${t.id}` });
  });
  await sendMessage(env, chatId, `${text}\n\nToque no número para concluir.`, rows);
}

async function newTask(env: Env, chatId: number, userId: string, title: string) {
  if (!title) {
    await sendMessage(env, chatId, 'Escreva a tarefa depois do comando, por exemplo: /nova pagar o condomínio');
    return;
  }
  if (title.length > 200) {
    await sendMessage(env, chatId, 'Tarefa longa demais: máximo de 200 caracteres.');
    return;
  }
  const today = todayIn(await timezoneOf(env, userId));
  const t = await createTask(env.DB, userId, { title, notes: null, important: false, urgent: false, area: null,
    dueDate: null, plannedDate: null, estimateMinutes: null, recurrence: 'NONE', goalId: null }, today);
  await sendMessage(env, chatId, `Tarefa criada (sem data): ${t.title}`);
}

async function notifications(env: Env, chatId: number, link: LinkRow, arg: string) {
  let notify = link.notify_daily === 1;
  let hour = link.daily_hour;
  if (!arg) {
    notify = !notify;
  } else {
    const n = arg.replace('h', '').trim();
    hour = /^\d{1,2}$/.test(n) ? Number(n) : -1;
    if (hour < 0 || hour > 23) {
      await sendMessage(env, chatId, 'Informe uma hora entre 0 e 23, por exemplo: /notificacoes 7');
      return;
    }
    notify = true;
  }
  await setSettings(env.DB, link.user_id, notify, hour, null);
  await sendMessage(env, chatId, notify ? `Resumo diário ligado, às ${hour}h (seu fuso).` : 'Resumo diário desligado.');
}

const WEEKDAYS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const weekday = (d: string) => WEEKDAYS[new Date(`${d}T00:00:00Z`).getUTCDay()];

/** Resumo do dia (comando /hoje e notificação diária). Só dados registrados. */
export async function todayText(env: Env, userId: string): Promise<string> {
  const d = await dashboard(env, userId);
  let s = `Hoje, ${weekday(d.date)} ${ddmm(d.date)}\n`;
  if (d.priorities.length) s += `\nPrioridades:${d.priorities.map((t) => `\n• ${t.title}`).join('')}\n`;
  s += `\nTarefas para hoje: ${d.todayTasksTotal}`;
  if (d.overdueTotal > 0) s += ` · atrasadas: ${d.overdueTotal}`;
  if (d.alerts.length) s += `\n\nAtenção:${d.alerts.map((a) => `\n• ${a.message}`).join('')}`;
  if (!d.priorities.length && d.todayTasksTotal === 0 && d.overdueTotal === 0 && !d.alerts.length) {
    s += '\nNada registrado para hoje.';
  }
  return s;
}

/** Semana de segunda a domingo que contém o dia. */
export function weekOf(day: string): { from: string; to: string } {
  const dow = new Date(`${day}T00:00:00Z`).getUTCDay();
  const from = addDays(day, -((dow + 6) % 7));
  return { from, to: addDays(from, 6) };
}

/** Instante UTC do início de um dia local (aproximação pelo deslocamento do fuso naquele dia). */
function startOfDayUtc(day: string, tz: string): string {
  const noon = new Date(`${day}T12:00:00Z`);
  const local = new Date(noon.toLocaleString('en-US', { timeZone: tz }));
  const utc = new Date(noon.toLocaleString('en-US', { timeZone: 'UTC' }));
  const offsetMs = local.getTime() - utc.getTime();
  return new Date(Date.parse(`${day}T00:00:00Z`) - offsetMs).toISOString();
}

async function weekText(env: Env, userId: string): Promise<string> {
  const tz = await timezoneOf(env, userId);
  const today = todayIn(tz);
  const w = weekOf(today);
  const prevFrom = addDays(w.from, -7);
  const count = async (from: string, toExclusive: string) => (await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM tasks WHERE user_id = ? AND status = 'DONE' AND completed_at >= ? AND completed_at < ?",
  ).bind(userId, startOfDayUtc(from, tz), startOfDayUtc(toExclusive, tz)).first<{ n: number }>())?.n ?? 0;
  const done = await count(w.from, addDays(w.to, 1));
  const previous = await count(prevFrom, w.from);
  const money = await env.DB.prepare(
    `SELECT COALESCE(SUM(CASE WHEN kind = 'EXPENSE' THEN paid_cents END), 0) AS paid,
            COALESCE(SUM(CASE WHEN kind = 'INCOME' THEN paid_cents END), 0) AS received
     FROM fin_transactions WHERE user_id = ? AND paid_date BETWEEN ? AND ?`,
  ).bind(userId, w.from, w.to).first<{ paid: number; received: number }>();
  let s = `Semana ${ddmm(w.from)} a ${ddmm(w.to)}${today < w.to ? ' (em andamento)' : ''}`;
  s += `\n\nTarefas concluídas: ${done} (anterior: ${previous})`;
  s += `\nPago: ${brl(money?.paid ?? 0)} · recebido: ${brl(money?.received ?? 0)}`;
  return s;
}

// ---------- Resumo diário (cron) ----------

/** Hora local (0–23) e data local de um instante. */
export function localHour(tz: string, now: Date): number {
  const h = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', hourCycle: 'h23' }).format(now);
  return Number(h);
}

export function digestDue(link: { last_digest_on: string | null; daily_hour: number }, today: string, hour: number) {
  return link.last_digest_on !== today && hour >= link.daily_hour && hour < link.daily_hour + GRACE_HOURS;
}

/** Envia o resumo do dia no horário escolhido (fuso do usuário), uma vez por dia. */
export async function sendDailyDigests(env: Env, now = new Date()) {
  if (!configured(env)) return;
  const { results } = await env.DB.prepare(
    'SELECT l.*, u.timezone FROM telegram_links l JOIN users u ON u.id = l.user_id WHERE l.notify_daily = 1',
  ).all<LinkRow & { timezone: string }>();
  let failures = 0;
  for (const link of results) {
    try {
      const today = todayIn(link.timezone, now);
      if (!digestDue(link, today, localHour(link.timezone, now))) continue;
      // Marca antes de enviar: se dois crons se sobrepuserem, só um manda.
      const mark = await env.DB.prepare(
        'UPDATE telegram_links SET last_digest_on = ? WHERE id = ? AND (last_digest_on IS NULL OR last_digest_on <> ?)',
      ).bind(today, link.id, today).run();
      if (mark.meta.changes !== 1) continue;
      try {
        await sendMessage(env, link.chat_id, await todayText(env, link.user_id));
      } catch (err) {
        // Falhou: desfaz a marcação para tentar de novo no próximo cron (dentro da janela).
        await env.DB.prepare('UPDATE telegram_links SET last_digest_on = ? WHERE id = ?')
          .bind(link.last_digest_on, link.id).run();
        throw err;
      }
    } catch (err) {
      failures++;
      console.error(`Telegram: resumo diário não enviado (${(err as Error)?.name})`);
    }
  }
  if (failures > 0 && failures === results.length) throw new Error('TelegramDigestFailed');
}

export async function cleanupTelegram(env: Env) {
  const hourAgo = new Date(Date.now() - 3_600_000).toISOString();
  const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM telegram_pairing_codes WHERE expires_at < ?').bind(nowIso()),
    env.DB.prepare('DELETE FROM telegram_pairing_failures WHERE at < ?').bind(hourAgo),
    env.DB.prepare('DELETE FROM telegram_updates WHERE received_at < ?').bind(weekAgo),
  ]);
}
