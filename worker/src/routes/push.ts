import { Hono } from 'hono';
import type { Env } from '../lib/http';
import { ApiError, json, newId, noContent, nowIso, pathId, readJson } from '../lib/http';
import { addDays, todayIn } from '../lib/dates';
import { Validator } from '../lib/validation';
import { type PushTarget, type VapidKeys, b64urlDecode, sendPush } from '../lib/webpush';
import { occurrences } from './agenda';
import { requireAuth } from './auth';
import { dashboard } from './dashboard';

/**
 * Notificações push (Web Push). No iPhone funcionam com o app adicionado à Tela de Início (iOS 16.4 ou mais novo).
 * O cron avisa antes dos compromissos (contando o deslocamento) e manda um resumo do dia no horário escolhido.
 */

type App = Hono<{ Bindings: Env; Variables: { userId: string } }>;

/** Serviços de push conhecidos. Qualquer outro endereço é recusado (evita usar o servidor para chamar URLs alheias). */
const PUSH_HOSTS = ['push.apple.com', 'fcm.googleapis.com', 'push.services.mozilla.com', 'notify.windows.com'];
const MAX_DEVICES = 10;
/** Lembrete atrasado mais que isso (ex.: notificações ligadas agora) não é enviado. */
const STALE_MINUTES = 60;
const DAILY_GRACE_HOURS = 3;

interface SubRow { id: string; user_id: string; endpoint: string; p256dh: string; auth: string; label: string | null;
  created_at: string; last_ok_at: string | null }
interface PrefsRow { event_lead_minutes: number; daily: number; daily_hour: number; last_daily_on: string | null;
  evening: number; evening_hour: number; last_evening_on: string | null }
const DEFAULT_PREFS: PrefsRow = { event_lead_minutes: 15, daily: 1, daily_hour: 7, last_daily_on: null, evening: 1,
  evening_hour: 21, last_evening_on: null };

export function vapidKeys(env: Env): VapidKeys | null {
  const publicKey = env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = env.VAPID_PRIVATE_KEY?.trim();
  if (!publicKey || !privateKey) return null;
  return { publicKey, privateKey, subject: env.VAPID_SUBJECT?.trim() || 'https://assistente-cg.workers.dev' };
}

export function allowedEndpoint(env: Env, endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (env.PUSH_TEST_ORIGIN && url.origin === env.PUSH_TEST_ORIGIN) return true;
  return url.protocol === 'https:' && PUSH_HOSTS.some((h) => url.hostname === h || url.hostname.endsWith(`.${h}`));
}

async function prefsOf(db: D1Database, userId: string): Promise<PrefsRow> {
  return (await db.prepare('SELECT * FROM push_prefs WHERE user_id = ?').bind(userId).first<PrefsRow>()) ?? DEFAULT_PREFS;
}

const prefsResponse = (p: PrefsRow) => ({ eventLeadMinutes: p.event_lead_minutes, daily: p.daily === 1, dailyHour: p.daily_hour,
  evening: p.evening === 1, eveningHour: p.evening_hour });

async function config(env: Env, userId: string) {
  const keys = vapidKeys(env);
  const { results } = await env.DB.prepare(
    'SELECT * FROM push_subscriptions WHERE user_id = ? ORDER BY created_at').bind(userId).all<SubRow>();
  return {
    configured: !!keys, publicKey: keys?.publicKey ?? null,
    devices: results.map((s) => ({ id: s.id, label: s.label, createdAt: s.created_at, lastOkAt: s.last_ok_at,
      endpoint: s.endpoint })),
    settings: prefsResponse(await prefsOf(env.DB, userId)),
  };
}

/** Manda para todos os aparelhos do usuário. Inscrições que o serviço diz não existirem mais são apagadas. */
export async function notifyUser(env: Env, userId: string, message: { title: string; body: string; url?: string; tag?: string }) {
  const keys = vapidKeys(env);
  if (!keys) return { sent: 0, failed: 0 };
  const { results } = await env.DB.prepare('SELECT * FROM push_subscriptions WHERE user_id = ?').bind(userId).all<SubRow>();
  let sent = 0;
  let failed = 0;
  for (const s of results) {
    try {
      const status = await sendPush(s as PushTarget, message, keys, { topic: message.tag });
      if (status >= 200 && status < 300) {
        sent++;
        await env.DB.prepare('UPDATE push_subscriptions SET last_ok_at = ? WHERE id = ?').bind(nowIso(), s.id).run();
      } else {
        failed++;
        if (status === 404 || status === 410) {
          await env.DB.prepare('DELETE FROM push_subscriptions WHERE id = ?').bind(s.id).run();
        }
        console.error(`Push recusado pelo serviço: status ${status}`);
      }
    } catch (err) {
      failed++;
      console.error(`Falha ao enviar push: ${(err as Error)?.name}`);
    }
  }
  return { sent, failed };
}

export function registerPushRoutes(app: App) {
  app.use('/api/push/*', requireAuth);

  app.get('/api/push/config', async (c) => json(await config(c.env, c.get('userId'))));

  app.post('/api/push/subscriptions', async (c) => {
    if (!vapidKeys(c.env)) throw new ApiError(503, 'PUSH_NOT_CONFIGURED', 'Notificações ainda não foram configuradas no servidor.');
    const v = Validator.of(await readJson(c, 8_000));
    const endpoint = v.text('endpoint', { required: 'Inscrição inválida.', max: 1000 });
    const keys = (v.raw('keys') ?? {}) as Record<string, unknown>;
    const label = v.text('label', { max: 80 });
    v.done();
    const p256dh = typeof keys.p256dh === 'string' ? keys.p256dh : '';
    const auth = typeof keys.auth === 'string' ? keys.auth : '';
    let valid = false;
    try {
      valid = b64urlDecode(p256dh).length === 65 && b64urlDecode(auth).length >= 16;
    } catch {
      valid = false;
    }
    if (!endpoint || !valid || !allowedEndpoint(c.env, endpoint)) {
      throw ApiError.badRequest('PUSH_INVALID', 'Este navegador enviou uma inscrição de notificações inválida.');
    }
    const userId = c.get('userId');
    const count = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM push_subscriptions WHERE user_id = ? AND endpoint <> ?')
      .bind(userId, endpoint).first<{ n: number }>();
    if ((count?.n ?? 0) >= MAX_DEVICES) {
      throw ApiError.badRequest('PUSH_TOO_MANY', `Limite de ${MAX_DEVICES} aparelhos. Remova um antes.`);
    }
    // O aparelho pertence a quem está logado agora: a inscrição troca de conta se já existir.
    await c.env.DB.batch([
      c.env.DB.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').bind(endpoint),
      c.env.DB.prepare(`INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, label, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(newId(), userId, endpoint, p256dh, auth, label, nowIso()),
      c.env.DB.prepare(`INSERT INTO push_prefs (user_id, updated_at) VALUES (?, ?) ON CONFLICT (user_id) DO NOTHING`)
        .bind(userId, nowIso()),
    ]);
    return json(await config(c.env, userId), 201);
  });

  app.post('/api/push/unsubscribe', async (c) => {
    const v = Validator.of(await readJson(c, 4_000));
    const endpoint = v.text('endpoint', { required: 'Inscrição inválida.', max: 1000 })!;
    v.done();
    await c.env.DB.prepare('DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?')
      .bind(endpoint, c.get('userId')).run();
    return noContent();
  });

  app.delete('/api/push/subscriptions/:id', async (c) => {
    const r = await c.env.DB.prepare('DELETE FROM push_subscriptions WHERE id = ? AND user_id = ?')
      .bind(pathId(c), c.get('userId')).run();
    if (r.meta.changes !== 1) throw ApiError.notFound('PUSH_DEVICE_NOT_FOUND', 'Aparelho não encontrado.');
    return noContent();
  });

  app.put('/api/push/settings', async (c) => {
    const body = (await readJson(c, 4_000) ?? {}) as Record<string, unknown>;
    const v = Validator.of(body);
    const current = await prefsOf(c.env.DB, c.get('userId'));
    const lead = v.int('eventLeadMinutes', { required: 'Informe a antecedência.', min: 0, max: 240,
      msg: 'Antecedência de 0 a 240 minutos.' });
    const daily = v.bool('daily');
    const hour = v.int('dailyHour', { required: 'Informe a hora.', min: 0, max: 23, msg: 'Hora entre 0 e 23.' });
    // Campos do fechamento do dia são opcionais: ausentes, ficam como estão.
    const evening = body.evening === undefined ? current.evening === 1 : v.bool('evening');
    const eveningHour = body.eveningHour === undefined ? current.evening_hour
      : v.int('eveningHour', { min: 0, max: 23, msg: 'Hora entre 0 e 23.' });
    v.done();
    await c.env.DB.prepare(`INSERT INTO push_prefs (user_id, event_lead_minutes, daily, daily_hour, evening, evening_hour,
      updated_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (user_id) DO UPDATE SET
      event_lead_minutes = excluded.event_lead_minutes, daily = excluded.daily, daily_hour = excluded.daily_hour,
      evening = excluded.evening, evening_hour = excluded.evening_hour, updated_at = excluded.updated_at`)
      .bind(c.get('userId'), lead, daily ? 1 : 0, hour, evening ? 1 : 0, eveningHour, nowIso()).run();
    return json(prefsResponse(await prefsOf(c.env.DB, c.get('userId'))));
  });

  app.post('/api/push/test', async (c) => {
    if (!vapidKeys(c.env)) throw new ApiError(503, 'PUSH_NOT_CONFIGURED', 'Notificações ainda não foram configuradas no servidor.');
    const r = await notifyUser(c.env, c.get('userId'), { title: 'Assistente CG',
      body: 'Notificações funcionando neste aparelho.', url: '/configuracoes', tag: 'test' });
    if (r.sent === 0 && r.failed === 0) {
      throw ApiError.badRequest('PUSH_NO_DEVICES', 'Nenhum aparelho com notificações ativadas.');
    }
    return json(r);
  });
}

// ---------- Cron ----------

/** Minutos desde a meia-noite no fuso do usuário. */
export function localMinutes(tz: string, now: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: 'numeric', hourCycle: 'h23' })
    .formatToParts(now);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return get('hour') * 60 + get('minute');
}

const hhmm = (m: number) => `${String(Math.floor(((m % 1440) + 1440) % 1440 / 60)).padStart(2, '0')}:${String(((m % 60) + 60) % 60).padStart(2, '0')}`;
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

async function markSent(db: D1Database, userId: string, key: string): Promise<boolean> {
  const r = await db.prepare('INSERT INTO push_sent (user_id, key, sent_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING')
    .bind(userId, key, nowIso()).run();
  return r.meta.changes === 1;
}

/** Lembretes de compromisso e resumo diário, para quem tem algum aparelho inscrito. Roda a cada 5 minutos. */
export async function sendPushReminders(env: Env, now = new Date()) {
  if (!vapidKeys(env)) return;
  const { results } = await env.DB.prepare(
    `SELECT DISTINCT s.user_id, u.timezone FROM push_subscriptions s JOIN users u ON u.id = s.user_id`,
  ).all<{ user_id: string; timezone: string }>();
  let failures = 0;
  for (const u of results) {
    try {
      const prefs = await prefsOf(env.DB, u.user_id);
      const today = todayIn(u.timezone, now);
      const nowMin = localMinutes(u.timezone, now);

      if (prefs.event_lead_minutes > 0) {
        const list = await occurrences(env.DB, u.user_id, today, addDays(today, 1));
        for (const o of list) {
          if (o.allDay || !o.startTime) continue;
          const start = (o.date === today ? 0 : 1440) + toMin(o.startTime);
          const leave = start - o.travelBefore;
          const notifyAt = leave - prefs.event_lead_minutes;
          if (notifyAt > nowMin || start <= nowMin || notifyAt < nowMin - STALE_MINUTES) continue;
          if (!(await markSent(env.DB, u.user_id, `ev:${o.eventId}:${o.date}:${o.startTime}`))) continue;
          const where = o.location ? ` · ${o.location}` : '';
          const body = o.travelBefore > 0
            ? (leave > nowMin ? `Saia às ${hhmm(leave)} (${o.travelBefore} min de deslocamento)${where}`
              : `Hora de sair: ${o.travelBefore} min de deslocamento${where}`)
            : `Começa em ${start - nowMin} min${where}`;
          await notifyUser(env, u.user_id, { title: `${o.title} às ${o.startTime.slice(0, 5)}`, body, url: '/agenda',
            tag: `ev-${o.eventId}`.slice(0, 32) });
        }
      }

      const hour = Math.floor(nowMin / 60);
      if (prefs.daily === 1 && prefs.last_daily_on !== today && hour >= prefs.daily_hour
        && hour < prefs.daily_hour + DAILY_GRACE_HOURS) {
        const mark = await env.DB.prepare(`UPDATE push_prefs SET last_daily_on = ? WHERE user_id = ?
          AND (last_daily_on IS NULL OR last_daily_on <> ?)`).bind(today, u.user_id, today).run();
        if (mark.meta.changes === 1) {
          const d = await dashboard(env, u.user_id);
          const first = d.events.find((e) => !e.allDay && e.startTime);
          const parts = [plural(d.events.length, 'compromisso', 'compromissos'),
            plural(d.todayTasksTotal, 'tarefa para hoje', 'tarefas para hoje')];
          let body = parts.join(' e ') + '.';
          if (first) body += ` Primeiro: ${first.title} às ${first.startTime!.slice(0, 5)}.`;
          if (d.overdueTotal > 0) body += ` ${plural(d.overdueTotal, 'atrasada', 'atrasadas')}.`;
          await notifyUser(env, u.user_id, { title: 'Seu dia', body, url: '/', tag: 'daily' });
        }
      }

      if (prefs.evening === 1 && prefs.last_evening_on !== today && hour >= prefs.evening_hour
        && hour < prefs.evening_hour + DAILY_GRACE_HOURS) {
        const mark = await env.DB.prepare(`UPDATE push_prefs SET last_evening_on = ? WHERE user_id = ?
          AND (last_evening_on IS NULL OR last_evening_on <> ?)`).bind(today, u.user_id, today).run();
        if (mark.meta.changes === 1) {
          const msg = await eveningMessage(env, u.user_id, today);
          if (msg) await notifyUser(env, u.user_id, { ...msg, tag: 'evening' });
        }
      }
    } catch (err) {
      failures++;
      console.error(`Push: lembretes não enviados (${(err as Error)?.name})`);
    }
  }
  if (failures > 0 && failures === results.length) throw new Error('PushRemindersFailed');
}

/**
 * Fechamento do dia: hábitos que faltam, convite ao diário e, aos domingos, a revisão da semana.
 * Sem nada a dizer (tudo feito, diário escrito, dia comum), não manda nada.
 */
export async function eveningMessage(env: Env, userId: string, today: string): Promise<{ title: string; body: string; url: string } | null> {
  const d = await dashboard(env, userId);
  const pending = d.habits.filter((h) => !h.done).map((h) => h.name);
  const journal = await env.DB.prepare('SELECT 1 FROM journal_entries WHERE user_id = ? AND day = ? LIMIT 1')
    .bind(userId, today).first();
  const sunday = new Date(`${today}T12:00:00Z`).getUTCDay() === 0;
  const parts: string[] = [];
  if (pending.length) {
    const names = pending.slice(0, 3).join(', ') + (pending.length > 3 ? ` e mais ${pending.length - 3}` : '');
    parts.push(`${pending.length === 1 ? 'Falta 1 hábito' : `Faltam ${pending.length} hábitos`}: ${names}.`);
  }
  if (!journal) parts.push('Anote como foi o dia no diário.');
  if (sunday) parts.push('Domingo: revise a semana e escolha as prioridades da próxima.');
  if (!parts.length) return null;
  const url = sunday ? '/revisao' : pending.length ? '/habitos' : '/diario';
  return { title: 'Fechamento do dia', body: parts.join(' '), url };
}

export async function cleanupPush(env: Env) {
  await env.DB.prepare('DELETE FROM push_sent WHERE sent_at < ?').bind(new Date(Date.now() - 3 * 86_400_000).toISOString()).run();
}
