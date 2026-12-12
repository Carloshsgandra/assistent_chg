import type { Context } from 'hono';

/** Variáveis do ambiente do Worker (wrangler.jsonc, segredos e .dev.vars). */
export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  JWT_SECRET: string;
  REGISTRATION_ENABLED?: string;
  COOKIE_SECURE?: string;
  /** Token do bot (@BotFather). Sem ele a integração com o Telegram fica desligada. */
  TELEGRAM_BOT_TOKEN?: string;
  /** Segredo que o Telegram manda no cabeçalho X-Telegram-Bot-Api-Secret-Token de cada webhook. */
  TELEGRAM_WEBHOOK_SECRET?: string;
  /** Só para testes: endereço alternativo da API do Telegram. */
  TELEGRAM_API_BASE?: string;
  /** Chave da API da Anthropic (segredo). Sem ela o assistente fica desligado. */
  ANTHROPIC_API_KEY?: string;
  /** Só para testes: endereço alternativo da API da Anthropic. */
  ANTHROPIC_BASE_URL?: string;
  /** Chave da API da Groq (segredo, plano gratuito). Quando definida, o assistente usa a Groq. */
  GROQ_API_KEY?: string;
  /** Só para testes: endereço alternativo da API da Groq. */
  GROQ_BASE_URL?: string;
  /** Modelo da Groq para texto e ferramentas. */
  GROQ_MODEL?: string;
  /** Modelo da Groq para mensagens com imagem. */
  GROQ_VISION_MODEL?: string;
  /** Chave pública VAPID (base64url, 65 bytes), pública por natureza: vai no wrangler.jsonc. */
  VAPID_PUBLIC_KEY?: string;
  /** Chave privada VAPID (segredo, só o "d" em base64url). Sem ela as notificações push ficam desligadas. */
  VAPID_PRIVATE_KEY?: string;
  /** Contato exigido pelos serviços de push (URL https do site ou mailto:). */
  VAPID_SUBJECT?: string;
  /** Só para testes: origem aceita como serviço de push. */
  PUSH_TEST_ORIGIN?: string;
  ASSISTANT_MODEL?: string;
  ASSISTANT_EFFORT?: string;
  ASSISTANT_MAX_MESSAGES_PER_HOUR?: string;
}

export type AppContext = Context<{ Bindings: Env; Variables: { userId: string } }>;

const TITLES: Record<number, string> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  409: 'Conflict',
  413: 'Content Too Large',
  429: 'Too Many Requests',
  500: 'Internal Server Error',
};

/** Erro de negócio: status HTTP, código estável (para o frontend) e mensagem em pt-BR. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly errors?: Record<string, string>,
  ) {
    super(message);
  }
  static badRequest(code: string, message: string) {
    return new ApiError(400, code, message);
  }
  static unauthorized(code: string, message: string) {
    return new ApiError(401, code, message);
  }
  static forbidden(code: string, message: string) {
    return new ApiError(403, code, message);
  }
  static notFound(code: string, message: string) {
    return new ApiError(404, code, message);
  }
  static conflict(code: string, message: string) {
    return new ApiError(409, code, message);
  }
}

/** Resposta RFC 9457 (application/problem+json), no mesmo formato da API em Java. */
export function problem(status: number, detail: string, code: string, instance: string,
  errors?: Record<string, string>): Response {
  const body: Record<string, unknown> = {
    type: 'about:blank',
    title: TITLES[status] ?? 'Error',
    status,
    detail,
    instance,
    code,
  };
  if (errors) body.errors = errors;
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/problem+json' },
  });
}

/** Remove campos nulos dos objetos, como a API Java (Jackson NON_NULL). */
export function stripNulls(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripNulls);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== null && v !== undefined) out[k] = stripNulls(v);
    }
    return out;
  }
  return value;
}

export function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(stripNulls(data)), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

export function noContent(headers: Record<string, string> = {}): Response {
  return new Response(null, { status: 204, headers });
}

/** Lê o corpo JSON; corpo ausente vira null; JSON inválido vira 400. */
export async function readJson(c: AppContext, maxBytes = 1_200_000): Promise<unknown> {
  const text = await c.req.text();
  if (text.length > maxBytes) {
    throw new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Requisição grande demais.');
  }
  if (!text.trim()) return null;
  try {
    return JSON.parse(text);
  } catch {
    throw ApiError.badRequest('MALFORMED_JSON', 'Corpo da requisição inválido.');
  }
}

export function newId(): string {
  return crypto.randomUUID();
}

export function nowIso(): string {
  return new Date().toISOString();
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Id de caminho inválido se comporta como inexistente (o Java devolvia 400 de conversão). */
export function pathId(c: AppContext, name = 'id'): string {
  const id = c.req.param(name) ?? '';
  if (!UUID_RE.test(id)) {
    throw ApiError.badRequest('INVALID_PARAMETER', `Parâmetro inválido: ${name}.`);
  }
  return id.toLowerCase();
}

export function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

/**
 * Contexto mínimo (env + userId) para reaproveitar serviços escritos para rotas fora de uma requisição HTTP,
 * como o cron do resumo diário e o webhook do Telegram. Só env e get('userId') existem nele.
 */
export function userContext(env: Env, userId: string): AppContext {
  return { env, get: (key: string) => (key === 'userId' ? userId : undefined) } as unknown as AppContext;
}
