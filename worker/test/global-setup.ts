import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Sobe o Worker local (wrangler dev) com um banco D1 novo e vazio só para os testes. */
export const TEST_PORT = 8799;
let proc: ChildProcess | undefined;
let dir: string | undefined;

export default async function setup() {
  dir = mkdtempSync(join(tmpdir(), 'cg-worker-test-'));
  execFileSync('npx', ['wrangler', 'd1', 'migrations', 'apply', 'assistente-cg', '--local', '--persist-to', dir],
    { stdio: 'ignore' });
  proc = spawn('npx', ['wrangler', 'dev', '--port', String(TEST_PORT), '--ip', '127.0.0.1', '--persist-to', dir,
    '--var', 'COOKIE_SECURE:false', '--var', 'REGISTRATION_ENABLED:true',
    '--var', 'JWT_SECRET:segredo-de-teste-com-mais-de-32-bytes-0123456789'], { stdio: 'ignore', detached: true });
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
  };
}
