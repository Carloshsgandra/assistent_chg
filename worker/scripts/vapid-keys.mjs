// Gera o par de chaves VAPID das notificações push.
// Uso: node scripts/vapid-keys.mjs /caminho/arquivo-privado
// A chave privada vai só para o arquivo (permissão 600), nunca para a tela. Depois:
//   npx wrangler secret put VAPID_PRIVATE_KEY < /caminho/arquivo-privado && rm /caminho/arquivo-privado
// A chave pública (impressa) vai em "vars.VAPID_PUBLIC_KEY" no wrangler.jsonc.
import { generateKeyPairSync } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const out = process.argv[2];
if (!out) {
  console.error('Informe o arquivo onde gravar a chave privada.');
  process.exit(1);
}
const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const jwk = privateKey.export({ format: 'jwk' });
const pub = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]);
writeFileSync(out, jwk.d, { mode: 0o600 });
console.log(pub.toString('base64url'));
