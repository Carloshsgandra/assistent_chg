import { describe, expect, it } from 'vitest';
import { BASE, Client, newUser, PASSWORD } from './client';

describe('autenticação', () => {
  it('cadastra, entra e devolve o perfil sem a senha', async () => {
    const c = await newUser('Henrique');
    const me = await c.get('/api/users/me');
    expect(me.status).toBe(200);
    expect(me.body.name).toBe('Henrique');
    expect(me.body.timezone).toBe('America/Sao_Paulo');
    expect(me.body).not.toHaveProperty('passwordHash');
    expect(c.cookie).toMatch(/^cg_refresh=/);
  });

  it('valida o cadastro com mensagens por campo', async () => {
    const r = await new Client().post('/api/auth/register', { name: '', email: 'x', password: 'curta' });
    expect(r.status).toBe(400);
    expect(r.body.code).toBe('VALIDATION_ERROR');
    expect(r.body.errors).toMatchObject({ name: 'Informe seu nome.', email: 'E-mail inválido.',
      password: 'A senha deve ter entre 10 e 72 caracteres.' });
  });

  it('recusa e-mail repetido (sem diferenciar maiúsculas)', async () => {
    const c = await newUser();
    const r = await new Client().post('/api/auth/register', { name: 'Outro', email: c.email.toUpperCase(),
      password: PASSWORD });
    expect(r.status).toBe(409);
    expect(r.body.code).toBe('EMAIL_IN_USE');
  });

  it('troca o refresh token a cada uso e encerra a sessão se um token antigo voltar', async () => {
    const c = await newUser();
    const first = c.cookie!;
    const r1 = await c.post('/api/auth/refresh');
    expect(r1.status).toBe(200);
    expect(r1.body.accessToken).toBeTruthy();
    expect(c.cookie).not.toBe(first);
    const second = c.cookie!;
    // Reapresenta o token já trocado: possível roubo.
    const thief = new Client();
    thief.cookie = first;
    const reuse = await thief.post('/api/auth/refresh');
    expect(reuse.status).toBe(401);
    expect(reuse.body.code).toBe('SESSION_REVOKED');
    // A família inteira caiu: nem o token mais novo vale.
    const after = new Client();
    after.cookie = second;
    expect((await after.post('/api/auth/refresh')).status).toBe(401);
  });

  it('logout revoga a sessão e limpa o cookie', async () => {
    const c = await newUser();
    const cookie = c.cookie!;
    const r = await c.post('/api/auth/logout');
    expect(r.status).toBe(204);
    expect(r.headers.get('set-cookie')).toContain('Max-Age=0');
    const again = new Client();
    again.cookie = cookie;
    expect((await again.post('/api/auth/refresh')).status).toBe(401);
  });

  it('cookie de sessão é HttpOnly, SameSite=Strict e restrito a /api/auth', async () => {
    const r = await fetch(`${BASE}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'C', email: `cookie${Date.now()}@exemplo.test`, password: PASSWORD }),
    });
    const sc = r.headers.get('set-cookie')!;
    expect(sc).toContain('HttpOnly');
    expect(sc).toContain('SameSite=Strict');
    expect(sc).toContain('Path=/api/auth');
  });

  it('troca de senha exige a atual e derruba as outras sessões', async () => {
    const c = await newUser();
    const other = new Client();
    other.cookie = c.cookie;
    expect((await c.post('/api/auth/password', { currentPassword: 'errada-123456', newPassword: 'nova-senha-1234' }))
      .status).toBe(403);
    const ok = await c.post('/api/auth/password', { currentPassword: PASSWORD, newPassword: 'nova-senha-1234' });
    expect(ok.status).toBe(200);
    expect((await other.post('/api/auth/refresh')).status).toBe(401);
    expect((await new Client().post('/api/auth/login', { email: c.email, password: 'nova-senha-1234' })).status).toBe(200);
  });

  it('API sem token dá 401; rota inexistente com token dá 404', async () => {
    expect((await new Client().get('/api/finance/summary')).status).toBe(401);
    const c = await newUser();
    const r = await c.get('/api/nao-existe');
    expect(r.status).toBe(404);
    expect(r.headers.get('content-security-policy')).toBe("default-src 'none'; frame-ancestors 'none'");
  });

  it('token adulterado é recusado', async () => {
    const c = await newUser();
    c.token = c.token!.slice(0, -2) + (c.token!.endsWith('A') ? 'BB' : 'AA');
    expect((await c.get('/api/users/me')).status).toBe(401);
  });

  it('exclui a conta com a senha e apaga os dados em cascata', async () => {
    const c = await newUser();
    await c.post('/api/finance/categories/defaults');
    expect((await c.del('/api/users/me', { password: 'errada-123456' })).status).toBe(403);
    expect((await c.del('/api/users/me', { password: PASSWORD })).status).toBe(204);
    const me = await c.get('/api/users/me');
    expect(me.status).toBe(401);
    expect(me.body.code).toBe('ACCOUNT_NOT_FOUND');
  });

  it('atualiza o perfil e valida o fuso', async () => {
    const c = await newUser();
    expect((await c.call('PATCH', '/api/users/me', { name: 'Novo', timezone: 'Lua/Base' })).body.code)
      .toBe('INVALID_TIMEZONE');
    const r = await c.call('PATCH', '/api/users/me', { name: ' Novo ', timezone: 'America/Manaus' });
    expect(r.body).toMatchObject({ name: 'Novo', timezone: 'America/Manaus' });
  });
  // Por último: as falhas também contam por IP (o mesmo em todos os testes locais).
  it('login errado dá 401 genérico e bloqueia após 5 falhas', async () => {
    const c = await newUser();
    for (let i = 0; i < 5; i++) {
      const r = await new Client().post('/api/auth/login', { email: c.email, password: 'senha-errada-000' });
      expect(r.status).toBe(401);
      expect(r.body.code).toBe('INVALID_CREDENTIALS');
    }
    const blocked = await new Client().post('/api/auth/login', { email: c.email, password: PASSWORD });
    expect(blocked.status).toBe(429);
  });

});
