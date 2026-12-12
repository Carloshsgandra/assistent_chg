import { Hono } from 'hono';
import type { Env } from '../lib/http';
import { ApiError, json, nowIso } from '../lib/http';
import { DEFAULT_GROQ_MODEL, DEFAULT_GROQ_VISION_MODEL, type GroqChoice, groqChat, groqConfigured } from '../lib/groq';
import { requireAuth } from './auth';
import { notifyUser, vapidKeys } from './push';

// Não importa assistant.ts nem telegram.ts: o assistente importa este módulo, e o ciclo deixaria constantes do
// Telegram sem valor na inicialização.

/**
 * Saúde do sistema, para o app seguir funcionando sem manutenção:
 * - o modelo de IA se troca sozinho quando o configurado sai do ar (já aconteceu com a Groq em 2026);
 * - cada rotina do cron registra a última execução; três falhas seguidas avisam o dono (push e Telegram);
 * - o espaço do banco é conferido de hora em hora, com aviso antes de chegar ao limite do plano gratuito.
 */

type App = Hono<{ Bindings: Env; Variables: { userId: string } }>;
export type ModelKind = 'text' | 'vision';

/** Limite de um banco D1 no plano gratuito. */
export const DB_LIMIT_BYTES = 500 * 1024 * 1024;
const DB_WARN_RATIO = 0.8;
const ALERT_AFTER_FAILURES = 3;

const JOB_LABELS: Record<string, string> = {
  telegram_digest: 'Resumo diário no Telegram',
  telegram_backup: 'Backup semanal no Telegram',
  push: 'Notificações no celular',
  maintenance: 'Verificação de hora em hora (IA e espaço)',
  cleanup: 'Limpeza diária',
};

// ---------- Estado simples ----------

export async function kvGet<T>(db: D1Database, key: string): Promise<T | null> {
  const row = await db.prepare('SELECT value FROM system_kv WHERE key = ?').bind(key).first<{ value: string }>();
  if (!row) return null;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return null;
  }
}

export async function kvSet(db: D1Database, key: string, value: unknown) {
  await db.prepare(`INSERT INTO system_kv (key, value, updated_at) VALUES (?, ?, ?)
    ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`)
    .bind(key, JSON.stringify(value), nowIso()).run();
}

export async function kvDelete(db: D1Database, key: string) {
  await db.prepare('DELETE FROM system_kv WHERE key = ?').bind(key).run();
}

// ---------- Avisos ao dono ----------

/** Dono = primeira conta criada. Recebe os avisos do sistema por push e, se vinculado, pelo Telegram. */
export async function notifyOwner(env: Env, title: string, body: string) {
  const owner = await env.DB.prepare('SELECT id FROM users ORDER BY created_at LIMIT 1').first<{ id: string }>();
  if (!owner) return;
  try {
    await notifyUser(env, owner.id, { title, body, url: '/configuracoes#sistema', tag: 'system' });
  } catch (err) {
    console.error(`Aviso do sistema por push falhou (${(err as Error)?.name})`);
  }
  if (env.TELEGRAM_BOT_TOKEN?.trim()) {
    const link = await env.DB.prepare('SELECT chat_id FROM telegram_links WHERE user_id = ?').bind(owner.id)
      .first<{ chat_id: number }>();
    if (link) {
      const base = env.TELEGRAM_API_BASE || 'https://api.telegram.org';
      await fetch(`${base}/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, { method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: link.chat_id, text: `⚠️ ${title}\n${body}` }) }).catch(() => undefined);
    }
  }
}

// ---------- Rotinas do cron ----------

interface JobRow { job: string; last_run_at: string | null; last_ok_at: string | null; last_error_at: string | null;
  last_error: string | null; failures: number; alerted: number }

/** Executa uma rotina do cron e registra o resultado. Nunca propaga o erro (uma rotina não derruba as outras). */
export async function track(env: Env, job: string, run: () => Promise<unknown>): Promise<void> {
  const at = nowIso();
  try {
    await run();
    await env.DB.prepare(`INSERT INTO job_runs (job, last_run_at, last_ok_at, failures, alerted) VALUES (?, ?, ?, 0, 0)
      ON CONFLICT (job) DO UPDATE SET last_run_at = excluded.last_run_at, last_ok_at = excluded.last_ok_at,
      failures = 0, alerted = 0`).bind(job, at, at).run();
  } catch (err) {
    // Só o tipo do erro: a mensagem pode carregar dados pessoais.
    const name = String((err as Error)?.name ?? 'Error').slice(0, 60);
    console.error(`Rotina ${job} falhou (${name})`);
    try {
      const row = await env.DB.prepare(`INSERT INTO job_runs (job, last_run_at, last_error_at, last_error, failures)
        VALUES (?, ?, ?, ?, 1) ON CONFLICT (job) DO UPDATE SET last_run_at = excluded.last_run_at,
        last_error_at = excluded.last_error_at, last_error = excluded.last_error, failures = job_runs.failures + 1
        RETURNING failures, alerted`).bind(job, at, at, name).first<{ failures: number; alerted: number }>();
      if (row && row.failures >= ALERT_AFTER_FAILURES && row.alerted === 0) {
        await env.DB.prepare('UPDATE job_runs SET alerted = 1 WHERE job = ?').bind(job).run();
        await notifyOwner(env, 'Uma rotina do Assistente CG está falhando',
          `"${JOB_LABELS[job] ?? job}" falhou ${row.failures} vezes seguidas. Veja Configurações › Saúde do sistema.`);
      }
    } catch {
      // Sem banco não há o que registrar.
    }
  }
}

// ---------- Modelo de IA que se ajusta sozinho ----------

/** Ordem de preferência quando o configurado sai do ar. Depois disso, qualquer modelo de chat ativo serve. */
const TEXT_PREFS = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'moonshotai/kimi-k2-instruct-0905', 'qwen/qwen3-32b',
  'llama-3.3-70b-versatile'];
const VISION_PREFS = ['qwen/qwen3.8-27b', 'meta-llama/llama-4-maverick-17b-128e-instruct',
  'meta-llama/llama-4-scout-17b-16e-instruct'];
const NOT_CHAT = /whisper|guard|tts|orpheus|playai|distil|compound|allam|safeguard|embed/i;
const VISION_HINT = /vision|-vl\b|llama-4|maverick|scout|qwen3\.[5-9]|gemma-?[3-9]|pixtral/i;

interface ModelSwap { model: string; replaces: string; at: string }
interface GroqModelInfo { id: string; active?: boolean; context_window?: number }

const swapKey = (kind: ModelKind) => `groq_model_${kind}`;

export function configuredGroqModel(env: Env, kind: ModelKind): string {
  return kind === 'vision' ? env.GROQ_VISION_MODEL?.trim() || DEFAULT_GROQ_VISION_MODEL
    : env.GROQ_MODEL?.trim() || DEFAULT_GROQ_MODEL;
}

/** Modelo em uso: o configurado, ou o substituto escolhido quando o configurado saiu do ar. */
export async function groqModelInUse(env: Env, kind: ModelKind): Promise<string> {
  const configured = configuredGroqModel(env, kind);
  const swap = await kvGet<ModelSwap>(env.DB, swapKey(kind)).catch(() => null);
  return swap && swap.replaces === configured ? swap.model : configured;
}

async function listGroqModels(env: Env): Promise<GroqModelInfo[] | null> {
  const base = (env.GROQ_BASE_URL || 'https://api.groq.com/openai').replace(/\/+$/, '');
  try {
    const r = await fetch(`${base}/v1/models`, { headers: { Authorization: `Bearer ${env.GROQ_API_KEY!.trim()}` },
      signal: AbortSignal.timeout(15_000) });
    if (!r.ok) return null;
    const data = await r.json<{ data?: GroqModelInfo[] }>();
    return Array.isArray(data?.data) ? data.data.filter((m) => typeof m.id === 'string' && m.active !== false) : null;
  } catch {
    return null;
  }
}

export function chooseModel(kind: ModelKind, configured: string, available: GroqModelInfo[], exclude: string[]): string | null {
  const ids = new Set(available.map((m) => m.id));
  const prefs = [configured, ...(kind === 'vision' ? VISION_PREFS : TEXT_PREFS)];
  const pref = prefs.find((id) => ids.has(id) && !exclude.includes(id));
  if (pref) return pref;
  const rest = available
    .filter((m) => !NOT_CHAT.test(m.id) && !exclude.includes(m.id) && (kind === 'text' || VISION_HINT.test(m.id)))
    .sort((a, b) => (b.context_window ?? 0) - (a.context_window ?? 0));
  return rest[0]?.id ?? null;
}

/** Troca o modelo quando o atual some. Devolve o novo, ou null se não houver alternativa. */
export async function replaceGroqModel(env: Env, kind: ModelKind, failed: string): Promise<string | null> {
  const available = await listGroqModels(env);
  if (!available) return null;
  const configured = configuredGroqModel(env, kind);
  const next = chooseModel(kind, configured, available, [failed]);
  if (!next) return null;
  if (next === configured) await kvDelete(env.DB, swapKey(kind));
  else await kvSet(env.DB, swapKey(kind), { model: next, replaces: configured, at: nowIso() } satisfies ModelSwap);
  await notifyOwner(env, 'A IA trocou de modelo sozinha',
    `${failed} não está mais disponível na Groq. O assistente passou a usar ${next}.`).catch(() => undefined);
  return next;
}

/** Chat na Groq que, se o modelo tiver saído do ar, escolhe outro e tenta de novo uma vez. */
export async function groqChatResilient(env: Env, kind: ModelKind, body: Record<string, unknown>): Promise<GroqChoice> {
  const model = await groqModelInUse(env, kind);
  try {
    return await groqChat(env, { ...body, model });
  } catch (err) {
    if (!(err instanceof ApiError) || err.code !== 'AI_MODEL_UNAVAILABLE') throw err;
    const next = await replaceGroqModel(env, kind, model);
    if (!next || next === model) throw err;
    return groqChat(env, { ...body, model: next });
  }
}

/** De hora em hora: volta ao modelo configurado quando ele está ativo; troca antes de alguém esbarrar no erro. */
export async function checkGroqModels(env: Env) {
  if (!groqConfigured(env)) return;
  const available = await listGroqModels(env);
  if (!available) throw new Error('GroqModelsUnavailable');
  const ids = new Set(available.map((m) => m.id));
  for (const kind of ['text', 'vision'] as const) {
    const configured = configuredGroqModel(env, kind);
    const inUse = await groqModelInUse(env, kind);
    if (ids.has(configured)) {
      if (inUse !== configured) await kvDelete(env.DB, swapKey(kind));
    } else if (!ids.has(inUse)) {
      await replaceGroqModel(env, kind, inUse);
    }
  }
  await kvSet(env.DB, 'groq_checked_at', nowIso());
}

// ---------- Espaço ----------

async function dbBytes(db: D1Database): Promise<number | null> {
  const r = await db.prepare('SELECT 1').run();
  const size = (r.meta as { size_after?: number }).size_after;
  return typeof size === 'number' ? size : null;
}

async function checkStorage(env: Env) {
  const bytes = await dbBytes(env.DB);
  if (bytes === null || bytes < DB_LIMIT_BYTES * DB_WARN_RATIO) return;
  const last = await kvGet<string>(env.DB, 'storage_alert_at');
  if (last && Date.now() - Date.parse(last) < 7 * 86_400_000) return;
  await kvSet(env.DB, 'storage_alert_at', nowIso());
  await notifyOwner(env, 'O banco do Assistente CG está quase cheio',
    `Usando ${Math.round(bytes / 1048576)} MB de ${DB_LIMIT_BYTES / 1048576} MB. Apague imagens ou conversas antigas.`);
}

/** Rotina de hora em hora. */
export async function hourlyMaintenance(env: Env) {
  const errors: unknown[] = [];
  await checkGroqModels(env).catch((e) => errors.push(e));
  await checkStorage(env).catch((e) => errors.push(e));
  if (errors.length) throw errors[0];
}

// ---------- Tela "Saúde do sistema" ----------

export async function systemStatus(env: Env) {
  const groq = groqConfigured(env);
  const anthropic = !groq && !!env.ANTHROPIC_API_KEY?.trim();
  const ai = { configured: groq || anthropic, provider: groq ? 'Groq' : anthropic ? 'Anthropic' : null,
    model: anthropic ? env.ASSISTANT_MODEL?.trim() || 'claude-opus-5-5' : null };
  const textInUse = groq ? await groqModelInUse(env, 'text') : ai.model;
  const visionInUse = groq ? await groqModelInUse(env, 'vision') : ai.model;
  const { results } = await env.DB.prepare('SELECT * FROM job_runs ORDER BY job').all<JobRow>();
  const images = await env.DB.prepare('SELECT COUNT(*) AS n, COALESCE(SUM(size), 0) AS bytes FROM images')
    .first<{ n: number; bytes: number }>();
  const lastRun = results.map((j) => j.last_run_at).filter(Boolean).sort().at(-1) ?? null;
  return {
    ai: {
      configured: ai.configured, provider: ai.provider, model: textInUse, visionModel: visionInUse,
      configuredModel: groq ? configuredGroqModel(env, 'text') : ai.model,
      autoSwitched: groq && (textInUse !== configuredGroqModel(env, 'text') || visionInUse !== configuredGroqModel(env, 'vision')),
      checkedAt: groq ? await kvGet<string>(env.DB, 'groq_checked_at') : null,
    },
    push: { configured: !!vapidKeys(env) },
    telegram: { configured: !!env.TELEGRAM_BOT_TOKEN?.trim() },
    cron: { lastRunAt: lastRun, healthy: !!lastRun && Date.now() - Date.parse(lastRun) < 30 * 60_000 },
    jobs: results.map((j) => ({ job: j.job, label: JOB_LABELS[j.job] ?? j.job, lastRunAt: j.last_run_at,
      lastOkAt: j.last_ok_at, lastErrorAt: j.last_error_at, failures: j.failures, ok: j.failures === 0 })),
    storage: { dbBytes: await dbBytes(env.DB), dbLimitBytes: DB_LIMIT_BYTES, images: images?.n ?? 0,
      imagesBytes: images?.bytes ?? 0 },
  };
}

export function registerSystemRoutes(app: App) {
  app.get('/api/system/status', requireAuth, async (c) => json(await systemStatus(c.env)));
}
