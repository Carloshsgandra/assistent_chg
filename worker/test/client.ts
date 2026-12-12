/** Cliente HTTP mínimo para os testes de API contra o wrangler dev local. */
export const BASE = 'http://127.0.0.1:8799';

export interface Res<T = any> {
  status: number;
  body: T;
  headers: Headers;
}

export class Client {
  token: string | null = null;
  cookie: string | null = null;

  constructor(readonly base = BASE) {}

  async call<T = any>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}):
    Promise<Res<T>> {
    const h: Record<string, string> = { ...headers };
    if (body !== undefined) h['Content-Type'] = 'application/json';
    if (this.token) h.Authorization = `Bearer ${this.token}`;
    if (this.cookie && path.startsWith('/api/auth')) h.Cookie = this.cookie;
    const r = await fetch(this.base + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
    const setCookie = r.headers.get('set-cookie');
    if (setCookie) {
      const value = setCookie.split(';')[0];
      this.cookie = value.endsWith('=') ? null : value;
    }
    const text = await r.text();
    return { status: r.status, body: text ? JSON.parse(text) : null, headers: r.headers };
  }

  get<T = any>(path: string) {
    return this.call<T>('GET', path);
  }
  post<T = any>(path: string, body?: unknown) {
    return this.call<T>('POST', path, body);
  }
  put<T = any>(path: string, body?: unknown) {
    return this.call<T>('PUT', path, body);
  }
  del<T = any>(path: string, body?: unknown) {
    return this.call<T>('DELETE', path, body);
  }
}

let seq = 0;
export const PASSWORD = 'senha-de-teste-123';

/** Cria uma conta nova e devolve o cliente já autenticado. */
export async function newUser(name = 'Teste', base = BASE): Promise<Client & { email: string }> {
  const c = new Client(base) as Client & { email: string };
  c.email = `u${Date.now()}-${seq++}@exemplo.test`;
  const r = await c.post('/api/auth/register', { name, email: c.email, password: PASSWORD,
    timezone: 'America/Sao_Paulo' });
  if (r.status !== 201) throw new Error(`cadastro falhou: ${r.status} ${JSON.stringify(r.body)}`);
  c.token = r.body.accessToken;
  return c;
}

/** Hoje em São Paulo, 'AAAA-MM-DD'. */
export function today(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit',
    day: '2-digit' }).format(new Date());
}
