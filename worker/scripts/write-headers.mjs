// Gera o _headers dos assets (telas) com a mesma CSP que a API Java usava para o frontend.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-hashes' 'sha256-MhtPZXr7+LpJUY5qtMutB+qWfQtMaPccfe7QXtCcEYc='",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const out = fileURLToPath(new URL('../../frontend/dist/frontend/browser/_headers', import.meta.url));
writeFileSync(out, `/*\n  Content-Security-Policy: ${csp}\n  Referrer-Policy: no-referrer\n  X-Content-Type-Options: nosniff\n  X-Frame-Options: DENY\n`);
console.log(`_headers gravado em ${out}`);
