#!/usr/bin/env node
/**
 * Registra (ou remove) o webhook do bot no Telegram, apontando para o Worker publicado.
 * Os valores vêm do ambiente do seu terminal, nunca de arquivos do repositório:
 *
 *   TELEGRAM_BOT_TOKEN=...  TELEGRAM_WEBHOOK_SECRET=...  node scripts/telegram-webhook.mjs https://assistente-cg.SUA-CONTA.workers.dev
 *   TELEGRAM_BOT_TOKEN=...  node scripts/telegram-webhook.mjs --remover
 *
 * Use os mesmos valores gravados no Worker com `npx wrangler secret put`.
 */
const token = process.env.TELEGRAM_BOT_TOKEN;
const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
const arg = process.argv[2];

if (!token || !arg) {
  console.error('Uso: TELEGRAM_BOT_TOKEN=... TELEGRAM_WEBHOOK_SECRET=... node scripts/telegram-webhook.mjs <url-do-worker>');
  console.error('     TELEGRAM_BOT_TOKEN=... node scripts/telegram-webhook.mjs --remover');
  process.exit(1);
}

async function call(method, body) {
  const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const data = await r.json();
  if (!data.ok) throw new Error(`${method}: ${data.description ?? r.status}`);
  return data.result;
}

if (arg === '--remover') {
  await call('deleteWebhook', { drop_pending_updates: false });
  console.log('Webhook removido.');
} else {
  if (!secret || secret.length < 16) {
    console.error('Defina TELEGRAM_WEBHOOK_SECRET com pelo menos 16 caracteres (o mesmo gravado no Worker).');
    process.exit(1);
  }
  const url = new URL('/api/telegram/webhook', arg).toString();
  if (!url.startsWith('https://')) {
    console.error('O Telegram só aceita webhook em https.');
    process.exit(1);
  }
  await call('setWebhook', { url, secret_token: secret, allowed_updates: ['message', 'callback_query'] });
  const info = await call('getWebhookInfo', {});
  console.log(`Webhook ativo em ${info.url}. Pendentes: ${info.pending_update_count}.`);
  if (info.last_error_message) console.log(`Último erro informado pelo Telegram: ${info.last_error_message}`);
}
