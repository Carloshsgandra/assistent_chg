import { Hono } from 'hono';
import type { Env } from './lib/http';
import { ApiError, json, problem } from './lib/http';
import { cleanupAuth, currentUser, registerAuthRoutes, requireAuth, userResponse } from './routes/auth';
import { exportAssistant, registerAssistantRoutes } from './routes/assistant';
import { exportEvents, exportHabits, registerAgendaRoutes } from './routes/agenda';
import { exportCareer, registerCareerRoutes } from './routes/career';
import { registerDashboardRoutes } from './routes/dashboard';
import { exportFocus, registerFocusRoutes } from './routes/focus';
import { exportLife, registerLifeRoutes } from './routes/life';
import { registerImageRoutes } from './routes/images';
import { cleanupPush, registerPushRoutes, sendPushReminders } from './routes/push';
import { registerReportRoutes } from './routes/reports';
import { registerReviewRoutes } from './routes/reviews';
import { exportStudies, registerStudyRoutes } from './routes/studies';
import { exportFinance, registerFinanceRoutes } from './routes/finance';
import { listGoals, registerGoalRoutes } from './routes/goals';
import { exportTasks, registerTaskRoutes } from './routes/tasks';
import { cleanupTelegram, registerTelegramRoutes, sendDailyDigests } from './routes/telegram';
import { todayIn } from './lib/dates';

/**
 * Assistente CG no Cloudflare Workers. O Worker atende só /api/*; as telas (Angular) saem direto dos
 * assets estáticos, com fallback de SPA configurado no wrangler.jsonc.
 */
const app = new Hono<{ Bindings: Env; Variables: { userId: string } }>();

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

app.get('/api/users/me/export', requireAuth, async (c) => {
  const user = await currentUser(c);
  const userId = c.get('userId');
  const today = todayIn(user.timezone);
  const life = await exportLife(c.env.DB, userId, today);
  const data = {
    exportedAt: new Date().toISOString(),
    profile: userResponse(user),
    tasks: await exportTasks(c.env.DB, userId, today),
    events: await exportEvents(c.env.DB, userId),
    habits: await exportHabits(c.env.DB, userId),
    goals: await listGoals(c.env.DB, userId, null, null),
    finance: await exportFinance(c),
    journal: life.journal,
    decisions: life.decisions,
    health: life.health,
    studies: await exportStudies(c.env.DB, userId, today),
    career: await exportCareer(c.env.DB, userId),
    focus: await exportFocus(c.env.DB, userId),
    assistant: await exportAssistant(c.env.DB, userId),
  };
  return json(data, 200, { 'Content-Disposition': 'attachment; filename="assistente-cg-dados.json"' });
});

// Rota de API inexistente: 401 sem login (não revela o que existe), 404 com login.
app.all('/api/*', requireAuth, (c) =>
  problem(404, 'Recurso não encontrado.', 'NOT_FOUND', new URL(c.req.url).pathname));

export default {
  fetch: app.fetch,
  /** Cron a cada 15 minutos: resumo diário do Telegram; uma vez por dia (03h UTC), a limpeza. */
  async scheduled(event: ScheduledController, env: Env, ctx: ExecutionContext) {
    const now = new Date(event.scheduledTime);
    const jobs = [sendDailyDigests(env, now), sendPushReminders(env, now)];
    if (now.getUTCHours() === 3 && now.getUTCMinutes() < 5) jobs.push(cleanupAuth(env), cleanupTelegram(env), cleanupPush(env));
    ctx.waitUntil(Promise.all(jobs));
    await Promise.all(jobs);
  },
} satisfies ExportedHandler<Env>;
