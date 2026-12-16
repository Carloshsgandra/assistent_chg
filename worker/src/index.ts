import { Hono } from 'hono';
import type { Env } from './lib/http';
import { ApiError, json, problem } from './lib/http';
import { cleanupAuth, registerAuthRoutes, requireAuth } from './routes/auth';
import { registerAssistantRoutes } from './routes/assistant';
import { registerAgendaRoutes } from './routes/agenda';
import { registerBackupRoutes, sendWeeklyBackups } from './routes/backup';
import { registerCareerRoutes } from './routes/career';
import { registerDashboardRoutes } from './routes/dashboard';
import { registerFocusRoutes } from './routes/focus';
import { registerLifeRoutes } from './routes/life';
import { registerImageRoutes } from './routes/images';
import { cleanupPush, registerPushRoutes, sendPushReminders } from './routes/push';
import { registerQuickRoutes } from './routes/quick';
import { registerReportRoutes } from './routes/reports';
import { registerReviewRoutes } from './routes/reviews';
import { registerStudyRoutes } from './routes/studies';
import { registerFinanceRoutes } from './routes/finance';
import { registerGoalRoutes } from './routes/goals';
import { hourlyMaintenance, registerSystemRoutes, track } from './routes/system';
import { registerTaskRoutes } from './routes/tasks';
import { cleanupTelegram, registerTelegramRoutes, sendDailyDigests } from './routes/telegram';

/**
 * Assistente CG no Cloudflare Workers. O Worker atende só /api/*; as telas (Angular) saem direto dos
 * assets estáticos, com fallback de SPA configurado no wrangler.jsonc.
 */
const app = new Hono<{ Bindings: Env; Variables: { userId: string } }>();

/** Segundo gatilho do wrangler.jsonc: rotinas de hora em hora (o outro roda a cada 5 minutos). */
const HOURLY_CRON = '0 * * * *';

const API_CSP = "default-src 'none'; frame-ancestors 'none'";

// Cabeçalhos de segurança das respostas da API (equivalentes aos do Spring Security).
app.use('*', async (c, next) => {
  await next();
  const h = c.res.headers;
  h.set('Content-Security-Policy', API_CSP);
  h.set('Referrer-Policy', 'no-referrer');
  h.set('X-Content-Type-Options', 'nosniff');
  h.set('X-Frame-Options', 'DENY');
  if (!h.has('Cache-Control')) h.set('Cache-Control', 'no-cache, no-store, max-age=0, must-revalidate');
  if (new URL(c.req.url).protocol === 'https:') {
    h.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
});

app.onError((err, c) => {
  const path = new URL(c.req.url).pathname;
  if (err instanceof ApiError) return problem(err.status, err.message, err.code, path, err.errors);
  // Só tipo e mensagem; nunca o corpo da requisição (pode conter senhas).
  console.error(`Erro inesperado: ${err.name}: ${err.message}`);
  return problem(500, 'Erro interno. Tente novamente em instantes.', 'INTERNAL_ERROR', path);
});

app.get('/api/health', (c) => json({ status: 'UP' }));

registerAuthRoutes(app);
registerFinanceRoutes(app);
registerQuickRoutes(app);
registerTaskRoutes(app);
registerGoalRoutes(app);
registerImageRoutes(app);
registerPushRoutes(app);
registerDashboardRoutes(app);
registerTelegramRoutes(app);
registerAssistantRoutes(app);
registerAgendaRoutes(app);
registerLifeRoutes(app);
registerStudyRoutes(app);
registerCareerRoutes(app);
registerReviewRoutes(app);
registerReportRoutes(app);
registerFocusRoutes(app);
registerBackupRoutes(app);
registerSystemRoutes(app);

// Rota de API inexistente: 401 sem login (não revela o que existe), 404 com login.
app.all('/api/*', requireAuth, (c) =>
  problem(404, 'Recurso não encontrado.', 'NOT_FOUND', new URL(c.req.url).pathname));

export default {
  fetch: app.fetch,
  /**
   * Cron a cada 5 minutos: resumos e lembretes no horário de cada usuário e backup semanal. De hora em hora, a
   * verificação do modelo de IA e do espaço; uma vez por dia (03h UTC), a limpeza. Cada rotina registra o
   * resultado em job_runs e avisa o dono depois de três falhas seguidas.
   */
  async scheduled(event: ScheduledController, env: Env, ctx: ExecutionContext) {
    const now = new Date(event.scheduledTime);
    const jobs: Promise<void>[] = [];
    if (event.cron === HOURLY_CRON) {
      jobs.push(track(env, 'maintenance', () => hourlyMaintenance(env)));
      if (now.getUTCHours() === 3) {
        jobs.push(track(env, 'cleanup', () => Promise.all([cleanupAuth(env), cleanupTelegram(env), cleanupPush(env)])));
      }
    } else {
      jobs.push(track(env, 'telegram_digest', () => sendDailyDigests(env, now)),
        track(env, 'push', () => sendPushReminders(env, now)),
        track(env, 'telegram_backup', () => sendWeeklyBackups(env, now)));
    }
    const all = Promise.all(jobs);
    ctx.waitUntil(all);
    await all;
  },
} satisfies ExportedHandler<Env>;
