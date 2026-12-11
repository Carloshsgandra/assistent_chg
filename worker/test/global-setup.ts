import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Sobe o Worker local (wrangler dev) com um banco D1 novo e vazio só para os testes. */
export const TEST_PORT = 8799;
/** API do Telegram falsa: grava cada chamada; GET /__calls lista, DELETE /__calls limpa. */
export const TELEGRAM_MOCK_PORT = 8798;
export const WEBHOOK_SECRET = 'segredo-do-webhook-de-teste-123';
let proc: ChildProcess | undefined;
let dir: string | undefined;
let mock: Server | undefined;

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
  dir = mkdtempSync(join(tmpdir(), 'cg-worker-test-'));
  execFileSync('npx', ['wrangler', 'd1', 'migrations', 'apply', 'assistente-cg', '--local', '--persist-to', dir],
    { stdio: 'ignore' });
  proc = spawn('npx', ['wrangler', 'dev', '--port', String(TEST_PORT), '--ip', '127.0.0.1', '--persist-to', dir,
    '--var', 'COOKIE_SECURE:false', '--var', 'REGISTRATION_ENABLED:true',
    '--var', 'JWT_SECRET:segredo-de-teste-com-mais-de-32-bytes-0123456789',
    '--var', 'TELEGRAM_BOT_TOKEN:123:token-falso', '--var', `TELEGRAM_WEBHOOK_SECRET:${WEBHOOK_SECRET}`,
    '--var', `TELEGRAM_API_BASE:http://127.0.0.1:${TELEGRAM_MOCK_PORT}`, '--test-scheduled'],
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
  };
}
