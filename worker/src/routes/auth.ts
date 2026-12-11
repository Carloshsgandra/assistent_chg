import { Hono } from 'hono';
import { getCookie } from 'hono/cookie';
import type { Env } from '../lib/http';
import { ApiError, json, newId, noContent, nowIso, readJson, type AppContext } from '../lib/http';
import { hashPassword, newToken, sha256Hex, signJwt, verifyJwt, verifyPassword } from '../lib/crypto';
import { canonicalTimezone, DEFAULT_TIMEZONE } from '../lib/dates';
import { Validator } from '../lib/validation';

export const JWT_ISSUER = 'assistente-cg';
const ACCESS_TTL_SECONDS = 15 * 60;
const REFRESH_TTL_SECONDS = 30 * 24 * 60 * 60;
const COOKIE_NAME = 'cg_refresh';
const COOKIE_PATH = '/api/auth';
const MAX_PASSWORD_BYTES = 72;
const USER_AGENT_MAX = 255;
const LOGIN_MAX_FAILURES = 5;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  name: string;
  timezone: string;
  created_at: string;
}

type App = Hono<{ Bindings: Env; Variables: { userId: string } }>;

export function userResponse(u: UserRow) {
  return { id: u.id, email: u.email, name: u.name, timezone: u.timezone, createdAt: u.created_at };
}

/** Conta do token. Conta excluída com token ainda válido = não autenticado. */
export async function currentUser(c: AppContext): Promise<UserRow> {
  const user = await c.env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(c.get('userId')).first<UserRow>();
  if (!user) throw ApiError.unauthorized('ACCOUNT_NOT_FOUND', 'Conta não encontrada. Entre novamente.');
  return user;
}

function secret(env: Env): string {
  const s = env.JWT_SECRET ?? '';
  if (new TextEncoder().encode(s).length < 32) {
    throw new Error('JWT_SECRET ausente ou com menos de 32 bytes.');
  }
  return s;
}

/** Middleware: exige Authorization: Bearer <jwt> válido. */
export async function requireAuth(c: AppContext, next: () => Promise<void>) {
  const header = c.req.header('Authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const claims = token ? await verifyJwt(token, secret(c.env), JWT_ISSUER, Math.floor(Date.now() / 1000)) : null;
  if (!claims) {
    throw ApiError.unauthorized('UNAUTHORIZED', 'Sua sessão expirou. Entre novamente.');
  }
  c.set('userId', claims.sub);
  await next();
}

function cookieSecure(env: Env): boolean {
  return env.COOKIE_SECURE !== 'false';
}

function refreshCookie(env: Env, value: string, maxAge: number): string {
  const parts = [`${COOKIE_NAME}=${value}`, `Path=${COOKIE_PATH}`, `Max-Age=${maxAge}`, 'HttpOnly', 'SameSite=Strict'];
  if (maxAge === 0) parts.push('Expires=Thu, 01 Jan 1970 00:00:00 GMT');
  if (cookieSecure(env)) parts.push('Secure');
  return parts.join('; ');
}

function truncate(ua: string | undefined): string | null {
  if (!ua) return null;
  return ua.length <= USER_AGENT_MAX ? ua : ua.slice(0, USER_AGENT_MAX);
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function requirePasswordWithinLimit(password: string) {
  if (new TextEncoder().encode(password).length > MAX_PASSWORD_BYTES) {
    throw ApiError.badRequest('PASSWORD_TOO_LONG', 'Senha longa demais (máximo de 72 bytes).');
  }
}

/** Abre uma sessão: grava o refresh token (só o hash) e emite o access token. */
async function startSession(c: AppContext, user: UserRow, familyId: string, status: number): Promise<Response> {
  const now = new Date();
  const raw = newToken();
  await c.env.DB.prepare(
    'INSERT INTO refresh_tokens (id, user_id, token_hash, family_id, expires_at, created_at, user_agent) VALUES (?,?,?,?,?,?,?)',
  )
    .bind(newId(), user.id, await sha256Hex(raw), familyId,
      new Date(now.getTime() + REFRESH_TTL_SECONDS * 1000).toISOString(), now.toISOString(),
      truncate(c.req.header('User-Agent')))
    .run();
  const iat = Math.floor(now.getTime() / 1000);
  const accessToken = await signJwt({ iss: JWT_ISSUER, sub: user.id, iat, exp: iat + ACCESS_TTL_SECONDS },
    secret(c.env));
  return json({ accessToken, tokenType: 'Bearer', expiresIn: ACCESS_TTL_SECONDS, user: userResponse(user) }, status, {
    'Set-Cookie': refreshCookie(c.env, raw, REFRESH_TTL_SECONDS),
    'Cache-Control': 'no-store',
  });
}

async function revokeFamily(c: AppContext, familyId: string): Promise<number> {
  const r = await c.env.DB.prepare('UPDATE refresh_tokens SET revoked_at = ? WHERE family_id = ? AND revoked_at IS NULL')
    .bind(nowIso(), familyId)
    .run();
  return r.meta.changes ?? 0;
}

async function revokeAllForUser(c: AppContext, userId: string) {
  await c.env.DB.prepare('UPDATE refresh_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL')
    .bind(nowIso(), userId)
    .run();
}

// Limite de tentativas de login (D1: vale para todas as instâncias do Worker).
async function isBlocked(c: AppContext, key: string): Promise<boolean> {
  const since = new Date(Date.now() - LOGIN_WINDOW_MS).toISOString();
  const row = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM login_failures WHERE key = ? AND at > ?')
    .bind(key, since)
    .first<{ n: number }>();
  return (row?.n ?? 0) >= LOGIN_MAX_FAILURES;
}

/** Hash fixo para e-mail inexistente, para o tempo de resposta não revelar contas cadastradas. */
let dummyHash: Promise<string> | null = null;

export function registerAuthRoutes(app: App) {
  app.get('/api/auth/config', (c) => json({ registrationEnabled: c.env.REGISTRATION_ENABLED !== 'false' }));

  app.post('/api/auth/register', async (c) => {
    if (c.env.REGISTRATION_ENABLED === 'false') {
      throw ApiError.forbidden('REGISTRATION_DISABLED', 'O cadastro de novas contas está desativado.');
    }
    const v = Validator.of(await readJson(c));
    const name = v.text('name', { required: 'Informe seu nome.', max: 120, maxMsg: 'Nome deve ter no máximo 120 caracteres.' });
    const email = v.text('email', { required: 'Informe o e-mail.', max: 254, maxMsg: 'E-mail longo demais.' });
    if (email && !EMAIL_RE.test(email.trim())) v.fail('email', 'E-mail inválido.');
    const password = v.text('password', { required: 'Informe a senha.', min: 10, max: 72,
      minMsg: 'A senha deve ter entre 10 e 72 caracteres.', maxMsg: 'A senha deve ter entre 10 e 72 caracteres.' });
    const tzRaw = v.text('timezone', { max: 64, maxMsg: 'Fuso horário inválido.' });
    v.done();
    requirePasswordWithinLimit(password!);
    let timezone = DEFAULT_TIMEZONE;
    if (tzRaw && tzRaw.trim()) {
      const tz = canonicalTimezone(tzRaw);
      if (!tz) throw ApiError.badRequest('INVALID_TIMEZONE', 'Fuso horário inválido: use um identificador como America/Sao_Paulo.');
      timezone = tz;
    }
    const normalized = normalizeEmail(email!);
    const exists = await c.env.DB.prepare('SELECT 1 FROM users WHERE lower(email) = ?').bind(normalized).first();
    if (exists) throw ApiError.conflict('EMAIL_IN_USE', 'Já existe uma conta com este e-mail.');
    const now = nowIso();
    const user: UserRow = { id: newId(), email: normalized, password_hash: await hashPassword(password!),
      name: name!.trim(), timezone, created_at: now };
    try {
      await c.env.DB.prepare(
        'INSERT INTO users (id, email, password_hash, name, timezone, created_at, updated_at) VALUES (?,?,?,?,?,?,?)',
      ).bind(user.id, user.email, user.password_hash, user.name, user.timezone, now, now).run();
    } catch {
      // Corrida entre dois cadastros simultâneos com o mesmo e-mail.
      throw ApiError.conflict('EMAIL_IN_USE', 'Já existe uma conta com este e-mail.');
    }
    console.log(`Conta criada: userId=${user.id}`);
    return startSession(c, user, newId(), 201);
  });

  app.post('/api/auth/login', async (c) => {
    const v = Validator.of(await readJson(c));
    const email = v.text('email', { required: 'Informe o e-mail.', max: 254, maxMsg: 'E-mail longo demais.' });
    const password = v.text('password', { required: 'Informe a senha.', max: 200, maxMsg: 'Senha longa demais.' });
    v.done();
    const normalized = normalizeEmail(email!);
    const emailKey = `email:${normalized}`;
    const ipKey = `ip:${c.req.header('CF-Connecting-IP') ?? 'local'}`;
    if (await isBlocked(c, emailKey) || await isBlocked(c, ipKey)) {
      throw new ApiError(429, 'TOO_MANY_ATTEMPTS', 'Muitas tentativas falhas. Aguarde alguns minutos e tente novamente.');
    }
    const user = await c.env.DB.prepare('SELECT * FROM users WHERE lower(email) = ?').bind(normalized).first<UserRow>();
    dummyHash ??= hashPassword(crypto.randomUUID());
    const matches = await verifyPassword(password!, user ? user.password_hash : await dummyHash);
    if (!user || !matches) {
      const at = nowIso();
      await c.env.DB.batch([
        c.env.DB.prepare('INSERT INTO login_failures (key, at) VALUES (?, ?)').bind(emailKey, at),
        c.env.DB.prepare('INSERT INTO login_failures (key, at) VALUES (?, ?)').bind(ipKey, at),
      ]);
      console.log('Login recusado');
      throw ApiError.unauthorized('INVALID_CREDENTIALS', 'E-mail ou senha incorretos.');
    }
    await c.env.DB.prepare('DELETE FROM login_failures WHERE key = ?').bind(emailKey).run();
    return startSession(c, user, newId(), 200);
  });

  app.post('/api/auth/refresh', async (c) => {
    const raw = getCookie(c, COOKIE_NAME);
    if (!raw) throw ApiError.unauthorized('NO_SESSION', 'Sessão ausente. Entre novamente.');
    const hash = await sha256Hex(raw);
    const current = await c.env.DB.prepare('SELECT * FROM refresh_tokens WHERE token_hash = ?').bind(hash)
      .first<{ id: string; user_id: string; family_id: string; expires_at: string; revoked_at: string | null }>();
    if (!current) throw ApiError.unauthorized('INVALID_SESSION', 'Sessão inválida. Entre novamente.');
    const reuse = async () => {
      // Token já trocado sendo reapresentado: possível roubo. Encerra a sessão inteira.
      const revoked = await revokeFamily(c, current.family_id);
      console.warn(`Reuso de refresh token detectado: userId=${current.user_id}, tokensRevogados=${revoked}`);
      return ApiError.unauthorized('SESSION_REVOKED', 'Sessão encerrada por segurança. Entre novamente.');
    };
    if (current.revoked_at) throw await reuse();
    if (current.expires_at <= nowIso()) throw ApiError.unauthorized('SESSION_EXPIRED', 'Sessão expirada. Entre novamente.');
    // Revoga só se ainda está ativo: duas trocas simultâneas do mesmo token não passam ambas.
    const r = await c.env.DB.prepare('UPDATE refresh_tokens SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL')
      .bind(nowIso(), current.id).run();
    if ((r.meta.changes ?? 0) !== 1) throw await reuse();
    const user = await c.env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(current.user_id).first<UserRow>();
    if (!user) throw ApiError.unauthorized('ACCOUNT_NOT_FOUND', 'Conta não encontrada. Entre novamente.');
    return startSession(c, user, current.family_id, 200);
  });

  app.post('/api/auth/logout', async (c) => {
    const raw = getCookie(c, COOKIE_NAME);
    if (raw) {
      const t = await c.env.DB.prepare('SELECT family_id FROM refresh_tokens WHERE token_hash = ?')
        .bind(await sha256Hex(raw)).first<{ family_id: string }>();
      if (t) await revokeFamily(c, t.family_id);
    }
    return noContent({ 'Set-Cookie': refreshCookie(c.env, '', 0) });
  });

  app.post('/api/auth/logout-all', requireAuth, async (c) => {
    await revokeAllForUser(c, c.get('userId'));
    return noContent({ 'Set-Cookie': refreshCookie(c.env, '', 0) });
  });

  app.post('/api/auth/password', requireAuth, async (c) => {
    const v = Validator.of(await readJson(c));
    const current = v.text('currentPassword', { required: 'Informe a senha atual.', max: 200, maxMsg: 'Senha longa demais.' });
    const next = v.text('newPassword', { required: 'Informe a nova senha.', min: 10, max: 72,
      minMsg: 'A senha deve ter entre 10 e 72 caracteres.', maxMsg: 'A senha deve ter entre 10 e 72 caracteres.' });
    v.done();
    const user = await currentUser(c);
    if (!(await verifyPassword(current!, user.password_hash))) {
      throw ApiError.forbidden('INVALID_PASSWORD', 'Senha atual incorreta.');
    }
    requirePasswordWithinLimit(next!);
    if (await verifyPassword(next!, user.password_hash)) {
      throw ApiError.badRequest('SAME_PASSWORD', 'A nova senha deve ser diferente da atual.');
    }
    const hash = await hashPassword(next!);
    await c.env.DB.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?')
      .bind(hash, nowIso(), user.id).run();
    // Encerra todas as outras sessões e abre uma nova para este dispositivo.
    await revokeAllForUser(c, user.id);
    return startSession(c, { ...user, password_hash: hash }, newId(), 200);
  });

  app.get('/api/auth/sessions', requireAuth, async (c) => {
    const { results } = await c.env.DB.prepare(
      'SELECT family_id, created_at, expires_at, user_agent FROM refresh_tokens WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ? ORDER BY created_at DESC',
    ).bind(c.get('userId'), nowIso()).all<{ family_id: string; created_at: string; expires_at: string; user_agent: string | null }>();
    return json(results.map((t) => ({ id: t.family_id, createdAt: t.created_at, expiresAt: t.expires_at,
      userAgent: t.user_agent })));
  });

  // Perfil
  app.get('/api/users/me', requireAuth, async (c) => json(userResponse(await currentUser(c))));

  app.patch('/api/users/me', requireAuth, async (c) => {
    const v = Validator.of(await readJson(c));
    const name = v.text('name', { required: 'Informe seu nome.', max: 120, maxMsg: 'Nome deve ter no máximo 120 caracteres.' });
    const tzRaw = v.text('timezone', { required: 'Informe o fuso horário.', max: 64, maxMsg: 'Fuso horário inválido.' });
    v.done();
    const tz = canonicalTimezone(tzRaw!);
    if (!tz) throw ApiError.badRequest('INVALID_TIMEZONE', 'Fuso horário inválido: use um identificador como America/Sao_Paulo.');
    const user = await currentUser(c);
    await c.env.DB.prepare('UPDATE users SET name = ?, timezone = ?, updated_at = ? WHERE id = ?')
      .bind(name!.trim(), tz, nowIso(), user.id).run();
    return json(userResponse({ ...user, name: name!.trim(), timezone: tz }));
  });

  app.delete('/api/users/me', requireAuth, async (c) => {
    const v = Validator.of(await readJson(c));
    const password = v.text('password', { required: 'Confirme com sua senha.' });
    v.done();
    const user = await currentUser(c);
    if (!(await verifyPassword(password!, user.password_hash))) {
      throw ApiError.forbidden('INVALID_PASSWORD', 'Senha incorreta.');
    }
    // Dados dependentes são removidos por ON DELETE CASCADE.
    await c.env.DB.prepare('DELETE FROM users WHERE id = ?').bind(user.id).run();
    return noContent({ 'Set-Cookie': refreshCookie(c.env, '', 0) });
  });
}

/** Limpeza diária (cron): sessões vencidas há mais de 1 dia e tentativas de login fora da janela. */
export async function cleanupAuth(env: Env) {
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM refresh_tokens WHERE expires_at < ?').bind(new Date(now - 86_400_000).toISOString()),
    env.DB.prepare('DELETE FROM login_failures WHERE at < ?').bind(new Date(now - LOGIN_WINDOW_MS).toISOString()),
  ]);
}
