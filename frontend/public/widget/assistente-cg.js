// Assistente CG — widget do iPhone (app Scriptable).
const BASE = '__BASE_URL__';
const KEYCHAIN = 'assistente-cg-atalho';
const fm = FileManager.local();
const CACHE = fm.joinPath(fm.documentsDirectory(), 'assistente-cg-cache.json');

const money = (n) => Number(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

function parseAmount(text) {
  let s = String(text).replace(/[^\d.,]/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = Math.round(Number(s) * 100) / 100;
  return Number.isFinite(n) && n > 0 ? n : null;
}

async function api(path, key, body) {
  const req = new Request(BASE + '/api/quick/' + path);
  req.headers = { 'X-Atalho-Key': key, 'Content-Type': 'application/json' };
  // O plano gratuito do Render adormece: a primeira chamada pode levar mais de um minuto.
  req.timeoutInterval = config.runsInWidget ? 20 : 120;
  if (body) {
    req.method = 'POST';
    req.body = JSON.stringify(body);
  }
  const text = await req.loadString();
  const status = req.response.statusCode;
  let data = {};
  try { data = JSON.parse(text); } catch (e) { /* página de erro do servidor */ }
  if (status >= 300) {
    const error = new Error(data.detail || 'Servidor indisponível (' + status + ').');
    error.status = status;
    throw error;
  }
  return data;
}

async function overview(key) {
  const data = await api('overview', key);
  fm.writeString(CACHE, JSON.stringify(data));
  return data;
}

async function message(title, text, actions = ['OK'], cancel) {
  const a = new Alert();
  a.title = title;
  a.message = text || '';
  actions.forEach((x) => a.addAction(x));
  if (cancel) a.addCancelAction(cancel);
  return a.presentAlert();
}

async function sheet(title, options) {
  const a = new Alert();
  a.title = title;
  options.forEach((x) => a.addAction(x));
  a.addCancelAction('Cancelar');
  return a.presentSheet();
}

async function askKey() {
  const a = new Alert();
  a.title = 'Chave do widget';
  a.message = 'Gere em Configurações › Widget do iPhone e cole aqui.';
  a.addTextField('cg_…', '');
  a.addAction('Salvar');
  a.addCancelAction('Cancelar');
  if ((await a.presentAlert()) < 0) return null;
  const key = a.textFieldValue(0).trim();
  if (!key) return null;
  Keychain.set(KEYCHAIN, key);
  return key;
}

async function launch(key, kind) {
  let data;
  try {
    data = await overview(key);
  } catch (e) {
    if (e.status === 401) throw e;
    data = fm.fileExists(CACHE) ? JSON.parse(fm.readString(CACHE)) : { categories: [] };
  }
  const income = kind === 'INCOME';
  const form = new Alert();
  form.title = income ? 'Nova entrada' : 'Novo gasto';
  form.addTextField('Valor (ex.: 25,90)', '').setDecimalPadKeyboard();
  form.addTextField('Descrição (opcional)', '');
  form.addAction('Continuar');
  form.addCancelAction('Cancelar');
  let amount = null;
  while (amount === null) {
    if ((await form.presentAlert()) < 0) return;
    amount = parseAmount(form.textFieldValue(0));
    if (amount === null) form.message = 'Informe um valor maior que zero.';
  }
  const categories = data.categories.filter((c) => c.kind === kind);
  let categoryId = null;
  if (categories.length) {
    const i = await sheet('Categoria', [...categories.map((c) => c.name), 'Sem categoria']);
    if (i < 0) return;
    categoryId = categories[i] ? categories[i].id : null;
  }
  // O mesmo requestId nas tentativas impede lançamento duplicado.
  const entry = { kind, amount, categoryId, description: form.textFieldValue(1).trim().slice(0, 160), requestId: UUID.string() };
  for (;;) {
    try {
      const r = await api('entries', key, entry);
      try { await overview(key); } catch (e) { /* o widget atualiza depois */ }
      await message(income ? 'Entrada lançada' : 'Gasto lançado', `${r.description}: ${money(r.amount)}\nSaldo do mês: ${money(r.balance)}`);
      return;
    } catch (e) {
      if (e.status === 401 || e.status === 400) throw e;
      if ((await message('Não enviado', e.message, ['Tentar de novo'], 'Desistir')) < 0) return;
    }
  }
}

function link(row, label, kind, color) {
  const button = row.addStack();
  button.backgroundColor = new Color(color);
  button.cornerRadius = 10;
  button.setPadding(8, 14, 8, 14);
  button.url = `scriptable:///run/${encodeURIComponent(Script.name())}?kind=${kind}`;
  const t = button.addText(label);
  t.font = Font.boldSystemFont(14);
  t.textColor = Color.white();
}

async function widget(key) {
  const w = new ListWidget();
  w.backgroundColor = new Color('#0f172a');
  w.refreshAfterDate = new Date(Date.now() + 30 * 60 * 1000);
  let data = null;
  let note = '';
  if (!key) note = 'Abra o script e cole a chave.';
  else {
    try {
      data = await overview(key);
    } catch (e) {
      if (e.status === 401) note = 'Chave revogada. Abra o script.';
      else if (fm.fileExists(CACHE)) {
        data = JSON.parse(fm.readString(CACHE));
        note = 'Sem conexão: dados antigos';
      } else note = 'Sem conexão.';
    }
  }
  const line = (text, size, color, bold) => {
    const t = w.addText(text);
    t.font = bold ? Font.boldSystemFont(size) : Font.systemFont(size);
    t.textColor = new Color(color);
    t.minimumScaleFactor = 0.6;
    t.lineLimit = 1;
  };
  line('Saldo do mês', 11, '#94a3b8');
  line(data ? money(data.balance) : '—', 24, data && data.balance < 0 ? '#f87171' : '#f8fafc', true);
  if (data) line('Gasto hoje ' + money(data.spentToday), 12, '#cbd5e1');
  if (note) line(note, 10, '#fbbf24');
  w.addSpacer();
  if (config.widgetFamily === 'small') {
    line('Toque para lançar', 12, '#818cf8', true);
    w.url = `scriptable:///run/${encodeURIComponent(Script.name())}`;
  } else {
    const row = w.addStack();
    link(row, '− Gasto', 'EXPENSE', '#dc2626');
    row.addSpacer(10);
    link(row, '+ Entrada', 'INCOME', '#16a34a');
  }
  return w;
}

async function main() {
  let key = Keychain.contains(KEYCHAIN) ? Keychain.get(KEYCHAIN) : null;
  if (config.runsInWidget) {
    Script.setWidget(await widget(key));
    return;
  }
  if (!key) key = await askKey();
  if (!key) return;
  let kind = args.queryParameters.kind;
  if (kind !== 'EXPENSE' && kind !== 'INCOME') {
    const i = await sheet('Assistente CG', ['Novo gasto', 'Nova entrada', 'Ver widget', 'Trocar chave']);
    if (i < 0) return;
    if (i === 2) return (await widget(key)).presentMedium();
    if (i === 3) return askKey();
    kind = i === 0 ? 'EXPENSE' : 'INCOME';
  }
  try {
    await launch(key, kind);
  } catch (e) {
    if (e.status === 401) {
      Keychain.remove(KEYCHAIN);
      await message('Chave inválida', 'Gere outra em Configurações e rode o script de novo.');
    } else await message('Erro', e.message);
  }
}

await main();
Script.complete();
