import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Sobe o Worker local (wrangler dev) com um banco D1 novo e vazio só para os testes. */
export const TEST_PORT = 8799;
/** API do Telegram falsa: grava cada chamada; GET /__calls lista, DELETE /__calls limpa. */
export const TELEGRAM_MOCK_PORT = 8798;
/**
 * API da Anthropic falsa (nunca a real). POST /__script enfileira respostas; cada chamada a /v1/messages consome
 * uma (ou devolve um texto padrão). GET /__calls lista os corpos recebidos; DELETE /__calls limpa tudo.
 */
export const ANTHROPIC_MOCK_PORT = 8797;
export const WEBHOOK_SECRET = 'segredo-do-webhook-de-teste-123';
let proc: ChildProcess | undefined;
let dir: string | undefined;
let mock: Server | undefined;

let claude: Server | undefined;

function startAnthropicMock(): Promise<void> {
  let queue: any[] = [];
  let calls: { headers: Record<string, unknown>; body: any }[] = [];
  claude = createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      res.setHeader('Content-Type', 'application/json');
      if (req.url === '/__script') {
        queue.push(...JSON.parse(raw));
        res.end('{}');
        return;
      }
      if (req.url === '/__calls') {
        if (req.method === 'DELETE') {
          calls = [];
          queue = [];
        }
        res.end(JSON.stringify(calls));
        return;
      }
      const { authorization: _a, 'x-api-key': _k, ...headers } = req.headers;
      calls.push({ headers, body: raw ? JSON.parse(raw) : null });
      const next = queue.shift() ?? { content: [{ type: 'text', text: 'ok' }], stop_reason: 'end_turn' };
      if (next.status) {
        res.statusCode = next.status;
        res.setHeader('retry-after-ms', '10');
        res.end(JSON.stringify({ type: 'error', error: { type: 'rate_limit_error', message: 'limite' } }));
        return;
      }
      res.end(JSON.stringify({ id: `msg_${calls.length}`, type: 'message', role: 'assistant', model: 'claude-opus-5-5',
        stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 }, ...next }));
    });
  });
  return new Promise((resolve) => claude!.listen(ANTHROPIC_MOCK_PORT, '127.0.0.1', resolve));
}

function startTelegramMock(): Promise<void> {
  let calls: { method: string; body: unknown }[] = [];
  mock = createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      res.setHeader('Content-Type', 'application/json');
      if (req.url === '/__calls') {
        if (req.method === 'DELETE') calls = [];
        res.end(JSON.stringify(calls));
        return;
      }
      const method = (req.url ?? '').split('/').pop() ?? '';
      calls.push({ method, body: raw ? JSON.parse(raw) : null });
      const result = method === 'getMe' ? { id: 1, is_bot: true, username: 'cg_teste_bot' } : true;
      res.end(JSON.stringify({ ok: true, result }));
    });
  });
  return new Promise((resolve) => mock!.listen(TELEGRAM_MOCK_PORT, '127.0.0.1', resolve));
}

export default async function setup() {
  await startTelegramMock();
  await startAnthropicMock();
  dir = mkdtempSync(join(tmpdir(), 'cg-worker-test-'));
  execFileSync('npx', ['wrangler', 'd1', 'migrations', 'apply', 'assistente-cg', '--local', '--persist-to', dir],
    { stdio: 'ignore' });
  proc = spawn('npx', ['wrangler', 'dev', '--port', String(TEST_PORT), '--ip', '127.0.0.1', '--persist-to', dir,
    '--var', 'COOKIE_SECURE:false', '--var', 'REGISTRATION_ENABLED:true',
    '--var', 'JWT_SECRET:segredo-de-teste-com-mais-de-32-bytes-0123456789',
    '--var', 'TELEGRAM_BOT_TOKEN:123:token-falso', '--var', `TELEGRAM_WEBHOOK_SECRET:${WEBHOOK_SECRET}`,
    '--var', `TELEGRAM_API_BASE:http://127.0.0.1:${TELEGRAM_MOCK_PORT}`, '--var', 'ANTHROPIC_API_KEY:chave-falsa-de-teste',
    '--var', `ANTHROPIC_BASE_URL:http://127.0.0.1:${ANTHROPIC_MOCK_PORT}`, '--var', 'ASSISTANT_MAX_MESSAGES_PER_HOUR:6',
    '--test-scheduled'],
  { stdio: 'ignore', detached: true });
  const deadline = Date.now() + 90_000;
  for (;;) {
    try {
      const r = await fetch(`http://127.0.0.1:${TEST_PORT}/api/health`);
      if (r.ok) break;
    } catch {
      // ainda subindo
    }
    if (Date.now() > deadline) throw new Error('wrangler dev não subiu');
    await new Promise((r) => setTimeout(r, 500));
  }
  return () => {
    if (proc?.pid) process.kill(-proc.pid, 'SIGTERM');
    if (dir) rmSync(dir, { recursive: true, force: true });
    mock?.close();
    claude?.close();
  };
}
