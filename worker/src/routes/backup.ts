import { Hono } from 'hono';
import type { Env } from '../lib/http';
import { ApiError, json, nowIso, userContext } from '../lib/http';
import { todayIn } from '../lib/dates';
import { exportAssistant } from './assistant';
import { exportEvents, exportHabits } from './agenda';
import { requireAuth, userResponse } from './auth';
import { exportCareer } from './career';
import { exportFinance } from './finance';
import { exportShortcutKeys } from './quick';
import { exportFocus } from './focus';
import { listGoals } from './goals';
import { exportLife } from './life';
import { exportStudies } from './studies';
import { exportTasks } from './tasks';
import { localHour, sendDocument, GRACE_HOURS } from './telegram';

/**
 * Exportação completa dos dados e backup semanal no Telegram (por escolha do usuário). O D1 guarda o histórico
 * de alterações por poucos dias no plano gratuito; o backup semanal fica no chat do próprio usuário, fora da
 * Cloudflare, sem nada para manter.
 */

type App = Hono<{ Bindings: Env; Variables: { userId: string } }>;
interface UserRow { id: string; email: string; name: string; timezone: string; created_at: string }

export async function buildExport(env: Env, userId: string) {
  const user = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(userId).first<UserRow>();
  if (!user) throw ApiError.notFound('USER_NOT_FOUND', 'Conta não encontrada.');
  const today = todayIn(user.timezone);
  const life = await exportLife(env.DB, userId, today);
  return {
    exportedAt: new Date().toISOString(),
    profile: userResponse(user as never),
    tasks: await exportTasks(env.DB, userId, today),
    events: await exportEvents(env.DB, userId),
    habits: await exportHabits(env.DB, userId),
    goals: await listGoals(env.DB, userId, null, null),
    finance: await exportFinance(userContext(env, userId)),
    shortcutKeys: await exportShortcutKeys(env.DB, userId),
    journal: life.journal,
    decisions: life.decisions,
    health: life.health,
    studies: await exportStudies(env.DB, userId, today),
    career: await exportCareer(env.DB, userId),
    focus: await exportFocus(env.DB, userId),
    assistant: await exportAssistant(env.DB, userId),
  };
}

async function sendBackup(env: Env, userId: string, chatId: number, today: string) {
  const data = await buildExport(env, userId);
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  await sendDocument(env, chatId, `assistente-cg-${today}.json`, bytes,
    `Backup do Assistente CG (${today}). Guarde este arquivo: ele tem todos os seus dados.`);
}

interface BackupLink { id: string; user_id: string; chat_id: number; daily_hour: number; last_backup_on: string | null;
  timezone: string }

/** Domingo, no horário do resumo do Telegram: manda o JSON com todos os dados para quem ligou o backup semanal. */
export async function sendWeeklyBackups(env: Env, now = new Date()) {
  if (!env.TELEGRAM_BOT_TOKEN?.trim()) return;
  const { results } = await env.DB.prepare(`SELECT l.id, l.user_id, l.chat_id, l.daily_hour, l.last_backup_on, u.timezone
    FROM telegram_links l JOIN users u ON u.id = l.user_id WHERE l.backup_weekly = 1`).all<BackupLink>();
  let failures = 0;
  for (const link of results) {
    const today = todayIn(link.timezone, now);
    const hour = localHour(link.timezone, now);
    if (new Date(`${today}T12:00:00Z`).getUTCDay() !== 0 || link.last_backup_on === today
      || hour < link.daily_hour || hour >= link.daily_hour + GRACE_HOURS) continue;
    const mark = await env.DB.prepare(`UPDATE telegram_links SET last_backup_on = ? WHERE id = ?
      AND (last_backup_on IS NULL OR last_backup_on <> ?)`).bind(today, link.id, today).run();
    if (mark.meta.changes !== 1) continue;
    try {
      await sendBackup(env, link.user_id, link.chat_id, today);
    } catch (err) {
      failures++;
      // Desfaz a marcação: tenta de novo no próximo cron, dentro da janela.
      await env.DB.prepare('UPDATE telegram_links SET last_backup_on = ? WHERE id = ?').bind(link.last_backup_on, link.id).run();
      console.error(`Telegram: backup semanal não enviado (${(err as Error)?.name})`);
    }
  }
  if (failures > 0) throw new Error('TelegramBackupFailed');
}

export function registerBackupRoutes(app: App) {
  app.get('/api/users/me/export', requireAuth, async (c) => json(await buildExport(c.env, c.get('userId')), 200,
    { 'Content-Disposition': 'attachment; filename="assistente-cg-dados.json"' }));

  /** Manda o backup agora para o Telegram vinculado (no máximo um a cada 10 minutos). */
  app.post('/api/telegram/backup', requireAuth, async (c) => {
    if (!c.env.TELEGRAM_BOT_TOKEN?.trim()) {
      throw new ApiError(503, 'TELEGRAM_NOT_CONFIGURED', 'O Telegram não está ativo neste servidor.');
    }
    const userId = c.get('userId');
    const link = await c.env.DB.prepare(`SELECT l.chat_id, u.timezone FROM telegram_links l JOIN users u ON u.id = l.user_id
      WHERE l.user_id = ?`).bind(userId).first<{ chat_id: number; timezone: string }>();
    if (!link) throw ApiError.notFound('TELEGRAM_NOT_LINKED', 'Nenhum Telegram vinculado.');
    const key = `backup_now:${userId}`;
    const last = await c.env.DB.prepare('SELECT updated_at FROM system_kv WHERE key = ?').bind(key).first<{ updated_at: string }>();
    if (last && Date.now() - Date.parse(last.updated_at) < 10 * 60_000) {
      throw new ApiError(429, 'BACKUP_TOO_SOON', 'Um backup acabou de ser enviado. Tente de novo em alguns minutos.');
    }
    await c.env.DB.prepare(`INSERT INTO system_kv (key, value, updated_at) VALUES (?, '1', ?)
      ON CONFLICT (key) DO UPDATE SET updated_at = excluded.updated_at`).bind(key, nowIso()).run();
    try {
      await sendBackup(c.env, userId, link.chat_id, todayIn(link.timezone));
    } catch (err) {
      await c.env.DB.prepare('DELETE FROM system_kv WHERE key = ?').bind(key).run();
      if (err instanceof ApiError) throw err;
      throw new ApiError(502, 'TELEGRAM_ERROR', 'O Telegram recusou o envio. Tente novamente.');
    }
    return json({ sent: true });
  });
}
