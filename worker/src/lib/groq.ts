import type { Env } from './http';
import { ApiError } from './http';

/**
 * Cliente mínimo da API da Groq (formato compatível com chat completions da OpenAI). Plano gratuito com limite
 * de requisições por minuto e por dia. Nunca loga o corpo das requisições nem das respostas.
 */

// Llama 3.3 70B e Llama 4 Scout foram desligados no plano gratuito em 2026 (ver console.groq.com/docs/deprecations).
export const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-120b';
export const DEFAULT_GROQ_VISION_MODEL = 'qwen/qwen3.8-27b';
const TIMEOUT_MS = 90_000;

export type GroqContent = string | ({ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } })[];
export interface GroqToolCall { id: string; type: 'function'; function: { name: string; arguments: string } }
export type GroqMessage =
  | { role: 'system' | 'user'; content: GroqContent }
  | { role: 'assistant'; content: string | null; tool_calls?: GroqToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string };
export interface GroqTool {
  type: 'function'; function: { name: string; description: string; parameters: Record<string, unknown> };
}
export interface GroqChoice {
  finish_reason: string; message: { role: 'assistant'; content: string | null; tool_calls?: GroqToolCall[] };
}

export const groqConfigured = (env: Env) => !!env.GROQ_API_KEY && env.GROQ_API_KEY.trim() !== '';
export const groqModel = (env: Env, withImage: boolean) => withImage
  ? env.GROQ_VISION_MODEL?.trim() || DEFAULT_GROQ_VISION_MODEL
  : env.GROQ_MODEL?.trim() || DEFAULT_GROQ_MODEL;

/** Uma chamada de chat. Erros viram ApiError com mensagem segura para o usuário. */
export async function groqChat(env: Env, body: Record<string, unknown>): Promise<GroqChoice> {
  const base = (env.GROQ_BASE_URL || 'https://api.groq.com/openai').replace(/\/+$/, '');
  let r: Response;
  try {
    r = await fetch(`${base}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.GROQ_API_KEY!.trim()}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    console.error(`Falha de comunicação com a Groq: ${(err as Error)?.name}`);
    throw new ApiError(502, 'AI_PROVIDER_ERROR', 'Não foi possível falar com o provedor de IA. Tente novamente.');
  }
  const data = await r.json<any>().catch(() => null);
  if (r.ok && Array.isArray(data?.choices) && data.choices[0]?.message) {
    const choice = data.choices[0] as GroqChoice;
    if (typeof choice.message.content === 'string') choice.message.content = stripReasoning(choice.message.content);
    return choice;
  }
  console.error(`Falha na API da Groq: status ${r.status}${data?.error?.code ? ` (${data.error.code})` : ''}`);
  if (r.status === 429) {
    throw new ApiError(429, 'AI_PROVIDER_BUSY',
      'O limite gratuito da Groq foi atingido por agora. Tente de novo em alguns minutos.');
  }
  if (r.status === 401 || r.status === 403) {
    throw new ApiError(502, 'AI_PROVIDER_ERROR', 'A chave do provedor de IA foi recusada. Verifique GROQ_API_KEY.');
  }
  if (r.status === 400 && data?.error?.code === 'tool_use_failed') {
    throw new ApiError(502, 'AI_TOOL_FAILED', 'O modelo se confundiu ao consultar seus dados. Tente reformular.');
  }
  if (r.status === 404 || data?.error?.code === 'model_not_found' || data?.error?.code === 'model_decommissioned') {
    throw new ApiError(502, 'AI_MODEL_UNAVAILABLE',
      `O modelo ${String(body.model)} não está disponível na Groq. Ajuste GROQ_MODEL ou GROQ_VISION_MODEL.`);
  }
  if (r.status === 413 || data?.error?.code === 'context_length_exceeded') {
    throw new ApiError(502, 'AI_PROVIDER_ERROR', 'A conversa ficou longa demais para o modelo. Comece uma conversa nova.');
  }
  throw new ApiError(502, 'AI_PROVIDER_ERROR', `O provedor de IA retornou um erro (${r.status}). Tente novamente.`);
}

/** Modelos de raciocínio (Qwen) podem devolver o pensamento entre <think>...</think> no texto: o usuário não vê. */
export function stripReasoning(text: string): string {
  return text.replace(/<think>[\s\S]*?<\/think>/g, '').replace(/^[\s\S]*?<\/think>/, '').trim();
}
