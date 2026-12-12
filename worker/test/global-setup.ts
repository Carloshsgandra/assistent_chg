import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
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
/** API da Groq falsa (nunca a real), no mesmo esquema da Anthropic falsa: /__script, /__calls. */
export const GROQ_MOCK_PORT = 8796;
/** Segundo Worker local, configurado com a Groq (o primeiro usa a Anthropic). */
export const GROQ_TEST_PORT = 8795;
export const WEBHOOK_SECRET = 'segredo-do-webhook-de-teste-123';
let proc: ChildProcess | undefined;
let dir: string | undefined;
let mock: Server | undefined;

let claude: Server | undefined;
let groq: Server | undefined;
let groqProc: ChildProcess | undefined;
let groqDir: string | undefined;

function startGroqMock(): Promise<void> {
  let queue: any[] = [];
  let calls: { headers: Record<string, unknown>; body: any }[] = [];
  const defaultModels = () => ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'qwen/qwen3.8-27b', 'whisper-large-v3']
    .map((id) => ({ id, object: 'model', active: true, context_window: 131072 }));
  let models = defaultModels();
  groq = createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      res.setHeader('Content-Type', 'application/json');
      // Lista de modelos: POST /__models troca, DELETE volta ao padrão; GET .../v1/models responde como a Groq.
      if (req.url === '/__models') {
        models = req.method === 'DELETE' ? defaultModels() : JSON.parse(raw);
        res.end('{}');
        return;
      }
      if (req.method === 'GET' && (req.url ?? '').endsWith('/v1/models')) {
        res.end(JSON.stringify({ object: 'list', data: models }));
        return;
      }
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
      const { authorization, ...headers } = req.headers;
      calls.push({ headers: { ...headers, authorization: authorization ? 'present' : 'absent' }, body: raw ? JSON.parse(raw) : null });
      const next = queue.shift() ?? { message: { role: 'assistant', content: 'ok' }, finish_reason: 'stop' };
      if (next.status) {
        res.statusCode = next.status;
        res.end(JSON.stringify({ error: { message: 'erro', code: next.code ?? null } }));
        return;
      }
      res.end(JSON.stringify({ id: `chatcmpl-${calls.length}`, object: 'chat.completion', model: 'falso',
        choices: [{ index: 0, ...next }] }));
    });
  });
  return new Promise((resolve) => groq!.listen(GROQ_MOCK_PORT, '127.0.0.1', resolve));
}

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
  let pushes: { path: string; headers: Record<string, unknown>; body: string }[] = [];
  mock = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      const buf = Buffer.concat(chunks);
      const raw = buf.toString('utf8');
      res.setHeader('Content-Type', 'application/json');
      // Serviço de push falso: guarda o corpo cifrado (base64) para o teste decifrar.
      if (req.url === '/__push') {
        if (req.method === 'DELETE') pushes = [];
        res.end(JSON.stringify(pushes));
        return;
      }
      if ((req.url ?? '').startsWith('/push/')) {
        pushes.push({ path: req.url!, headers: req.headers, body: buf.toString('base64') });
        res.statusCode = req.url!.startsWith('/push/gone') ? 410 : 201;
        res.end('');
        return;
      }
      if (req.url === '/__calls') {
        if (req.method === 'DELETE') calls = [];
        res.end(JSON.stringify(calls));
        return;
      }
      if ((req.url ?? '').startsWith('/file/')) {
        res.setHeader('Content-Type', 'image/jpeg');
        res.end(Buffer.from('foto-falsa'));
        return;
      }
      const method = (req.url ?? '').split('/').pop() ?? '';
      const multipart = String(req.headers['content-type'] ?? '').startsWith('multipart/');
      calls.push({ method, body: multipart ? { multipart: raw } : raw ? JSON.parse(raw) : null });
      const result = method === 'getMe' ? { id: 1, is_bot: true, username: 'cg_teste_bot' }
        : method === 'getFile' ? { file_id: 'f1', file_path: 'photos/f1.jpg', file_size: 10 } : true;
      res.end(JSON.stringify({ ok: true, result }));
    });
  });
  return new Promise((resolve) => mock!.listen(TELEGRAM_MOCK_PORT, '127.0.0.1', resolve));
}

async function waitUp(port: number) {
  const deadline = Date.now() + 90_000;
  for (;;) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/api/health`);
      if (r.ok) return;
    } catch {
      // ainda subindo
    }
    if (Date.now() > deadline) throw new Error('wrangler dev não subiu');
    await new Promise((r) => setTimeout(r, 500));
  }
}

/** Par VAPID só de teste, gerado a cada execução. */
const vapid = (() => {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const jwk = privateKey.export({ format: 'jwk' }) as { d: string; x: string; y: string };
  const pub = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]);
  return { publicKey: pub.toString('base64url'), privateKey: jwk.d };
})();
export const VAPID_TEST_PUBLIC_KEY = vapid.publicKey;

const COMMON_VARS = ['--var', 'COOKIE_SECURE:false', '--var', 'REGISTRATION_ENABLED:true',
  '--var', 'JWT_SECRET:segredo-de-teste-com-mais-de-32-bytes-0123456789',
  '--var', 'TELEGRAM_BOT_TOKEN:123:token-falso', '--var', `TELEGRAM_WEBHOOK_SECRET:${WEBHOOK_SECRET}`,
  '--var', `TELEGRAM_API_BASE:http://127.0.0.1:${TELEGRAM_MOCK_PORT}`, '--var', 'ASSISTANT_MAX_MESSAGES_PER_HOUR:6'];

export default async function setup() {
  await startTelegramMock();
  await startAnthropicMock();
  await startGroqMock();
  groqDir = mkdtempSync(join(tmpdir(), 'cg-worker-test-groq-'));
  execFileSync('npx', ['wrangler', 'd1', 'migrations', 'apply', 'assistente-cg', '--local', '--persist-to', groqDir],
    { stdio: 'ignore' });
  groqProc = spawn('npx', ['wrangler', 'dev', '--port', String(GROQ_TEST_PORT), '--ip', '127.0.0.1',
    '--inspector-port', '9330', '--persist-to', groqDir, ...COMMON_VARS, '--var', 'GROQ_API_KEY:chave-groq-falsa',
    '--var', `GROQ_BASE_URL:http://127.0.0.1:${GROQ_MOCK_PORT}/openai`, '--test-scheduled'],
    { stdio: 'ignore', detached: true });
  dir = mkdtempSync(join(tmpdir(), 'cg-worker-test-'));
  execFileSync('npx', ['wrangler', 'd1', 'migrations', 'apply', 'assistente-cg', '--local', '--persist-to', dir],
    { stdio: 'ignore' });
  proc = spawn('npx', ['wrangler', 'dev', '--port', String(TEST_PORT), '--ip', '127.0.0.1', '--persist-to', dir,
    ...COMMON_VARS, '--var', 'ANTHROPIC_API_KEY:chave-falsa-de-teste',
    '--var', `VAPID_PUBLIC_KEY:${vapid.publicKey}`, '--var', `VAPID_PRIVATE_KEY:${vapid.privateKey}`,
    '--var', 'VAPID_SUBJECT:https://assistente.test', '--var', `PUSH_TEST_ORIGIN:http://127.0.0.1:${TELEGRAM_MOCK_PORT}`,
    '--var', `ANTHROPIC_BASE_URL:http://127.0.0.1:${ANTHROPIC_MOCK_PORT}`, '--test-scheduled'],
  { stdio: 'ignore', detached: true });
  await waitUp(TEST_PORT);
  await waitUp(GROQ_TEST_PORT);
  return () => {
    if (proc?.pid) process.kill(-proc.pid, 'SIGTERM');
    if (groqProc?.pid) process.kill(-groqProc.pid, 'SIGTERM');
    if (dir) rmSync(dir, { recursive: true, force: true });
    if (groqDir) rmSync(groqDir, { recursive: true, force: true });
    mock?.close();
    claude?.close();
    groq?.close();
  };
}
