import { createECDH, createPublicKey, hkdfSync, createDecipheriv, randomBytes, randomUUID, verify } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { BASE, newUser, today } from './client';

const MOCK = 'http://127.0.0.1:8798';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg==', 'base64');

/** Um "navegador" de teste: par ECDH e segredo de autenticação, como o PushManager gera. */
function device(prefix = 'dev') {
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  const auth = randomBytes(16);
  const endpoint = `${MOCK}/push/${prefix}-${randomUUID()}`;
  return { ecdh, auth, endpoint,
    subscription: { endpoint, keys: { p256dh: ecdh.getPublicKey().toString('base64url'), auth: auth.toString('base64url') } } };
}

/** Decifra um corpo aes128gcm (RFC 8291) com a chave do aparelho. */
function decrypt(dev: ReturnType<typeof device>, body: Buffer): any {
  const salt = body.subarray(0, 16);
  const idlen = body[20];
  const asPublic = body.subarray(21, 21 + idlen);
  const cipher = body.subarray(21 + idlen);
  const secret = dev.ecdh.computeSecret(asPublic);
  const info = Buffer.concat([Buffer.from('WebPush: info\0'), dev.ecdh.getPublicKey(), asPublic]);
  const ikm = Buffer.from(hkdfSync('sha256', secret, dev.auth, info, 32));
  const cek = Buffer.from(hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16));
  const nonce = Buffer.from(hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12));
  const d = createDecipheriv('aes-128-gcm', cek, nonce);
  d.setAuthTag(cipher.subarray(cipher.length - 16));
  const plain = Buffer.concat([d.update(cipher.subarray(0, cipher.length - 16)), d.final()]);
  expect(plain[plain.length - 1]).toBe(2);
  return JSON.parse(plain.subarray(0, plain.length - 1).toString('utf8'));
}

async function pushesTo(dev: ReturnType<typeof device>): Promise<{ headers: Record<string, string>; body: Buffer }[]> {
  const all = (await (await fetch(`${MOCK}/__push`)).json()) as { path: string; headers: any; body: string }[];
  return all.filter((p) => dev.endpoint.endsWith(p.path)).map((p) => ({ headers: p.headers, body: Buffer.from(p.body, 'base64') }));
}

/** Minutos desde a meia-noite em São Paulo (fuso dos usuários de teste). */
function nowMinutes(): number {
  const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit',
    hourCycle: 'h23' }).format(new Date()).split(':').map(Number);
  return h * 60 + m;
}
const addDay = (d: string) => {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + 1);
  return x.toISOString().slice(0, 10);
};
const runCron = () => fetch(`${BASE}/__scheduled?cron=*/5+*+*+*+*`);
const ALL_DAYS = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];

describe('notificações push', () => {
  it('inscreve o aparelho, manda o teste cifrado e assinado com VAPID', async () => {
    const c = await newUser();
    const cfg = (await c.get('/api/push/config')).body;
    expect(cfg).toMatchObject({ configured: true, devices: [],
      settings: { eventLeadMinutes: 15, daily: true, dailyHour: 7 } });
    expect(Buffer.from(cfg.publicKey, 'base64url')).toHaveLength(65);

    const dev = device();
    const r = await c.post('/api/push/subscriptions', { ...dev.subscription, label: 'iPhone' });
    expect(r.status).toBe(201);
    expect(r.body.devices).toMatchObject([{ label: 'iPhone', endpoint: dev.endpoint }]);
    // Endereço fora dos serviços de push conhecidos é recusado.
    const evil = await c.post('/api/push/subscriptions', { ...dev.subscription, endpoint: 'https://exemplo.test/x' });
    expect(evil.body.code).toBe('PUSH_INVALID');
    const badKey = await c.post('/api/push/subscriptions', { endpoint: dev.endpoint, keys: { p256dh: 'abc', auth: 'x' } });
    expect(badKey.body.code).toBe('PUSH_INVALID');

    expect((await c.post('/api/push/test')).body).toEqual({ sent: 1, failed: 0 });
    const [p] = await pushesTo(dev);
    expect(p.headers['content-encoding']).toBe('aes128gcm');
    expect(p.headers['ttl']).toBe('3600');
    expect(decrypt(dev, p.body)).toMatchObject({ title: 'Assistente CG', body: 'Notificações funcionando neste aparelho.' });

    // Authorization: vapid t=<JWT ES256>, k=<chave pública>
    const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(p.headers['authorization']);
    expect(m).not.toBeNull();
    const [, h, claims, sig, k] = m!;
    expect(k).toBe(cfg.publicKey);
    expect(JSON.parse(Buffer.from(claims, 'base64url').toString())).toMatchObject({ aud: MOCK, sub: 'https://assistente.test' });
    const pub = Buffer.from(k, 'base64url');
    const key = createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: pub.subarray(1, 33).toString('base64url'),
      y: pub.subarray(33).toString('base64url') }, format: 'jwk' });
    expect(verify('sha256', Buffer.from(`${h}.${claims}`), { key, dsaEncoding: 'ieee-p1363' },
      Buffer.from(sig, 'base64url'))).toBe(true);

    // Outra conta não remove o aparelho; o dono remove.
    const other = await newUser();
    const id = r.body.devices[0].id;
    expect((await other.del(`/api/push/subscriptions/${id}`)).status).toBe(404);
    expect((await c.post('/api/push/unsubscribe', { endpoint: dev.endpoint })).status).toBe(204);
    expect((await c.get('/api/push/config')).body.devices).toEqual([]);
    expect((await c.post('/api/push/test')).body.code).toBe('PUSH_NO_DEVICES');
  });

  it('inscrição que o serviço diz não existir mais (410) é apagada', async () => {
    const c = await newUser();
    const dev = device('gone');
    await c.post('/api/push/subscriptions', dev.subscription);
    expect((await c.post('/api/push/test')).body).toEqual({ sent: 0, failed: 1 });
    expect((await c.get('/api/push/config')).body.devices).toEqual([]);
  });

  it('cron avisa antes do compromisso contando o deslocamento, uma vez só, e manda o resumo do dia', async () => {
    const c = await newUser();
    const dev = device();
    await c.post('/api/push/subscriptions', dev.subscription);
    expect((await c.put('/api/push/settings', { eventLeadMinutes: 30, daily: false, dailyHour: 7 })).body)
      .toEqual({ eventLeadMinutes: 30, daily: false, dailyHour: 7, evening: true, eveningHour: 21 });
    expect((await c.put('/api/push/settings', { eventLeadMinutes: 999, daily: true, dailyHour: 7 })).body.errors)
      .toEqual({ eventLeadMinutes: 'Antecedência de 0 a 240 minutos.' });

    // Começa daqui a 30 min, 10 min de deslocamento, aviso 30 min antes da saída: já devia ter avisado.
    const start = nowMinutes() + 30;
    const date = start >= 1440 ? addDay(today()) : today();
    const hh = (n: number) => `${String(Math.floor((n % 1440) / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
    await c.post('/api/events', { title: 'Dentista', category: 'HEALTH', kind: 'FIXED', date, startTime: hh(start),
      endTime: hh(Math.min((start % 1440) + 30, 1439)), travelBefore: 10, location: 'Centro' });
    await runCron();
    await runCron();
    const got = (await pushesTo(dev)).map((p) => decrypt(dev, p.body));
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ title: `Dentista às ${hh(start)}`, url: '/agenda' });
    expect(got[0].body).toMatch(/^Saia às \d\d:\d\d \(10 min de deslocamento\) · Centro$/);

    // Resumo do dia no horário escolhido (a hora atual), uma vez por dia.
    await c.put('/api/push/settings', { eventLeadMinutes: 0, daily: true, dailyHour: Math.floor(nowMinutes() / 60) });
    await runCron();
    await runCron();
    const all = (await pushesTo(dev)).map((p) => decrypt(dev, p.body));
    const daily = all.filter((x) => x.title === 'Seu dia');
    expect(daily).toHaveLength(1);
    expect(daily[0].body).toMatch(/compromisso/);
  });

  it('fechamento do dia: hábitos que faltam e convite ao diário, uma vez; nada a dizer, nada enviado', async () => {
    const c = await newUser();
    const dev = device();
    await c.post('/api/push/subscriptions', dev.subscription);
    const hour = Math.floor(nowMinutes() / 60);
    expect((await c.put('/api/push/settings', { eventLeadMinutes: 0, daily: false, dailyHour: 7, evening: true,
      eveningHour: hour })).body).toMatchObject({ evening: true, eveningHour: hour });
    // Campos do fechamento ausentes não mudam nada.
    expect((await c.put('/api/push/settings', { eventLeadMinutes: 0, daily: false, dailyHour: 7 })).body.eveningHour).toBe(hour);
    await c.post('/api/habits', { name: 'Ler 10 páginas', days: ALL_DAYS });
    await runCron();
    await runCron();
    const got = (await pushesTo(dev)).map((p) => decrypt(dev, p.body)).filter((x) => x.title === 'Fechamento do dia');
    expect(got).toHaveLength(1);
    expect(got[0].body).toContain('Falta 1 hábito: Ler 10 páginas.');
    expect(got[0].body).toContain('diário');

    // Hábito feito e diário escrito num dia comum: sem mensagem.
    const quiet = await newUser();
    const dev2 = device();
    await quiet.post('/api/push/subscriptions', dev2.subscription);
    await quiet.put('/api/push/settings', { eventLeadMinutes: 0, daily: false, dailyHour: 7, evening: true, eveningHour: hour });
    await quiet.post('/api/journal/entries', { kind: 'DAILY', content: 'Dia bom' });
    await runCron();
    const sunday = new Date(`${today()}T12:00:00Z`).getUTCDay() === 0;
    expect((await pushesTo(dev2)).length).toBe(sunday ? 1 : 0);
  });
});

describe('saúde do sistema', () => {
  it('registra cada rotina do cron e mostra o estado', async () => {
    const c = await newUser();
    await runCron();
    await fetch(`${BASE}/__scheduled?cron=0+*+*+*+*`);
    const s = (await c.get('/api/system/status')).body;
    expect(s.ai).toMatchObject({ configured: true, provider: 'Anthropic', autoSwitched: false });
    expect(s.push).toEqual({ configured: true });
    expect(s.cron.healthy).toBe(true);
    const jobs = Object.fromEntries(s.jobs.map((j: any) => [j.job, j]));
    for (const j of ['push', 'telegram_digest', 'telegram_backup', 'maintenance']) {
      expect(jobs[j]).toMatchObject({ ok: true, failures: 0 });
    }
    expect(s.storage.dbLimitBytes).toBe(500 * 1024 * 1024);
    expect(s.storage.dbBytes).toBeGreaterThan(0);
    expect((await fetch(`${BASE}/api/system/status`)).status).toBe(401);
  });
});

describe('imagens dos objetivos', () => {
  async function upload(token: string, goalId: string, bytes: Buffer, name = 'a.png') {
    const form = new FormData();
    form.append('file', new Blob([bytes]), name);
    const r = await fetch(`${BASE}/api/goals/${goalId}/image`, { method: 'PUT', headers: { Authorization: `Bearer ${token}` },
      body: form });
    return { status: r.status, body: await r.json() as any };
  }

  it('envia, lê, troca e remove; só o dono vê; valida o conteúdo real', async () => {
    const c = await newUser();
    const g = (await c.post('/api/goals', { title: 'Viajar', category: 'EXPERIENCES', targetYear: 2027 })).body;
    const up = await upload(c.token!, g.id, PNG);
    expect(up.status).toBe(200);
    expect(up.body.imageId).toBeTruthy();
    const img = await fetch(`${BASE}/api/images/${up.body.imageId}`, { headers: { Authorization: `Bearer ${c.token}` } });
    expect(img.headers.get('content-type')).toBe('image/png');
    expect(Buffer.from(await img.arrayBuffer()).equals(PNG)).toBe(true);

    const other = await newUser();
    expect((await fetch(`${BASE}/api/images/${up.body.imageId}`, { headers: { Authorization: `Bearer ${other.token}` } })).status)
      .toBe(404);
    expect((await upload(other.token!, g.id, PNG)).status).toBe(404);

    const fake = await upload(c.token!, g.id, Buffer.from('<svg onload=alert(1)>'), 'x.png');
    expect(fake.body.code).toBe('IMAGE_TYPE');

    const second = await upload(c.token!, g.id, PNG);
    expect(second.body.imageId).not.toBe(up.body.imageId);
    expect((await fetch(`${BASE}/api/images/${up.body.imageId}`, { headers: { Authorization: `Bearer ${c.token}` } })).status)
      .toBe(404);
    const removed = await c.del(`/api/goals/${g.id}/image`);
    expect(removed.body.imageId).toBeUndefined();
    expect((await fetch(`${BASE}/api/images/${second.body.imageId}`, { headers: { Authorization: `Bearer ${c.token}` } })).status)
      .toBe(404);
  });
});
