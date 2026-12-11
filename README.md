# Assistente CG

Sistema operacional pessoal: uma central de comando para organizar rotina, metas, finanças, estudos e carreira,
com um assistente de IA crítico e objetivo — acessível pelo Web App e, futuramente, pelo Telegram, sobre os mesmos dados.

> **Estado atual: Fase 6 — Evolução (parcial).** Além da organização, do desenvolvimento pessoal, da revisão
> semanal/mensal, do assistente com IA (só propõe; você confirma) e do bot do Telegram, há importação de extratos
> CSV com prévia e detecção de duplicados, relatórios de tendência e análise de padrões com amostra mínima.
> A integração com o Google Agenda ainda não existe: depende de credenciais OAuth (veja PROGRESSO).
> Veja [docs/PROGRESSO.md](docs/PROGRESSO.md) para o que existe e o que vem a seguir.

## Stack

| Camada    | Tecnologia |
|-----------|------------|
| Backend   | Java 21, Spring Boot 4.1, Spring Security (JWT via OAuth2 Resource Server), Spring Data JPA/Hibernate, Bean Validation, Maven |
| Banco     | PostgreSQL 18, migrations com Flyway |
| Frontend  | Angular 21 (standalone, signals, zoneless), TypeScript, SCSS |
| Testes    | JUnit 5 + MockMvc + PostgreSQL real embarcado (backend); Vitest (frontend) |

Arquitetura e decisões: [docs/ARQUITETURA.md](docs/ARQUITETURA.md).

## Estrutura

```
assistent_chg/
├── backend/            API REST (monólito modular Spring Boot)
├── frontend/           Web App Angular
├── docs/               Arquitetura, progresso e decisões
├── docker-compose.yml  PostgreSQL para desenvolvimento
└── .env.example        Variáveis de ambiente (copie para .env)
```

## Pré-requisitos

- Java 21+ (o Maven Wrapper `./mvnw` já baixa o Maven)
- Node.js 22.12+ (ou 24+) e npm
- **Um** destes para o banco:
  - Docker (recomendado), **ou**
  - nenhum: o modo “PostgreSQL embarcado” baixa os binários oficiais do PostgreSQL automaticamente.

## Configuração (uma vez)

```bash
cp .env.example .env
```

Edite o `.env`:

- `APP_JWT_SECRET`: gere com `openssl rand -base64 48` (obrigatório; a API não sobe sem ele).
- `POSTGRES_PASSWORD` e `DB_PASSWORD`: a mesma senha forte.
- Depois de criar sua conta, mude `APP_REGISTRATION_ENABLED=false` para bloquear novos cadastros.

O backend lê o `.env` da raiz automaticamente. O `.env` está no `.gitignore` — nunca o commite.

## Executar localmente

### Opção A — com Docker

```bash
docker compose up -d
```

```bash
cd backend && ./mvnw spring-boot:run
```

```bash
cd frontend && npm install && npm start
```

### Opção B — sem Docker (PostgreSQL embarcado)

```bash
cd backend && ./mvnw spring-boot:test-run
```

Sobe a API com um PostgreSQL 18 real e persistente em `backend/.local-db/` (porta 54329). Destinado só a
desenvolvimento. Depois, em outro terminal:

```bash
cd frontend && npm install && npm start
```

Acesse **http://localhost:4200** e crie sua conta. O Angular encaminha `/api` para `http://localhost:8080`.
Se a porta 8080 estiver ocupada, rode a API em outra porta e aponte o proxy:

```bash
cd backend && SERVER_PORT=8081 ./mvnw spring-boot:test-run
```

```bash
cd frontend && BACKEND_URL=http://localhost:8081 npm start
```

## Testes

```bash
cd backend && ./mvnw test
```

Os testes de integração usam um PostgreSQL real embarcado (não precisam de Docker) e rodam as migrations Flyway.

```bash
cd frontend && npx ng test --watch=false
```

## API

| Método | Rota | Auth | Descrição |
|--------|------|------|-----------|
| GET    | `/api/auth/config` | — | Se o cadastro está habilitado |
| POST   | `/api/auth/register` | — | Cria conta; retorna access token e define cookie de sessão |
| POST   | `/api/auth/login` | — | Login (limitado a 5 falhas / 15 min por e-mail e por IP) |
| POST   | `/api/auth/refresh` | cookie | Renova o access token (rotação do refresh token) |
| POST   | `/api/auth/logout` | cookie | Encerra a sessão atual |
| POST   | `/api/auth/logout-all` | Bearer | Encerra todas as sessões |
| POST   | `/api/auth/password` | Bearer | Troca a senha e encerra as outras sessões |
| GET    | `/api/auth/sessions` | Bearer | Sessões ativas |
| GET    | `/api/users/me` | Bearer | Perfil |
| PATCH  | `/api/users/me` | Bearer | Atualiza nome e fuso horário |
| GET    | `/api/users/me/export` | Bearer | Exporta todos os dados (JSON) |
| DELETE | `/api/users/me` | Bearer | Exclui conta e dados (exige senha) |
| GET    | `/actuator/health` | — | Saúde da aplicação |

Organização pessoal (Fase 2) — todas exigem Bearer e só enxergam dados do próprio usuário (recurso alheio = 404):

| Método | Rota | Descrição |
|--------|------|-----------|
| GET    | `/api/dashboard` | Painel do dia: prioridades, agenda, tarefas de hoje/atrasadas, hábitos, objetivos, carga, alertas |
| GET    | `/api/tasks?view=TODAY\|UPCOMING\|OVERDUE\|NO_DATE\|OPEN\|DONE&goalId=` | Lista tarefas |
| POST/PUT/DELETE | `/api/tasks`, `/api/tasks/{id}` | Cria, edita, exclui |
| POST   | `/api/tasks/{id}/complete`, `/api/tasks/{id}/reopen` | Conclui (gera a próxima se recorrente) / reabre |
| GET/PUT | `/api/tasks/priorities?date=` | Até 3 prioridades do dia (`{"taskIds": [...]}`) |
| GET    | `/api/events?from=&to=` | Ocorrências no intervalo (máx. 62 dias), recorrências expandidas |
| GET/POST/PUT/DELETE | `/api/events`, `/api/events/{id}` | Compromissos (fixos, flexíveis, blocos de tempo; repetição semanal) |
| DELETE | `/api/events/{id}/occurrences/{date}` | Cancela uma única ocorrência |
| GET    | `/api/habits?from=&to=&includeArchived=` | Hábitos com marcações e estatísticas (28 dias) |
| POST/PUT/DELETE | `/api/habits`, `/api/habits/{id}` | Cria, edita/arquiva, exclui |
| PUT/DELETE | `/api/habits/{id}/checks/{date}` | Marca/desmarca um dia (não aceita datas futuras) |
| GET    | `/api/goals?year=&status=` | Objetivos |
| GET/POST/PUT/DELETE | `/api/goals`, `/api/goals/{id}` | Objetivos com métrica opcional |
| POST/PUT/DELETE | `/api/goals/{id}/milestones[/{milestoneId}]` | Marcos |
| PUT/DELETE | `/api/goals/{id}/image` | Imagem do Vision Board (multipart `file`; JPEG/PNG/WebP, ≤ 5 MB, validada pelo conteúdo) |
| GET    | `/api/images/{id}` | Baixa imagem própria (o frontend usa blob, pois exige Bearer) |

Desenvolvimento pessoal (Fase 3) — mesmas regras (Bearer, dados só do próprio usuário):

| Método | Rota | Descrição |
|--------|------|-----------|
| GET    | `/api/finance/summary?month=YYYY-MM` | Resumo do mês: receitas/despesas (previsto × realizado), saldos, categorias × limites, 6 meses, contas próximas |
| GET/POST/PUT/DELETE | `/api/finance/categories[/{id}]`; POST `/api/finance/categories/defaults` | Categorias (padrão só quando pedido) |
| GET    | `/api/finance/transactions?month=&kind=&categoryId=&status=PAID\|PENDING` | Lançamentos |
| POST/PUT/DELETE | `/api/finance/transactions[/{id}]` | Lançamento com valor previsto e, se pago, valor e data efetivos |
| POST   | `/api/finance/transactions/{id}/pay`, `/unpay` | Marca pago (valor/data opcionais) / desfaz |
| POST   | `/api/finance/months/{month}/copy-fixed` | Copia as despesas fixas do mês anterior (idempotente) |
| GET/PUT | `/api/finance/budgets/{month}`; POST `/copy-previous` | Limites por categoria |
| GET/POST/PUT/DELETE | `/api/finance/debts[/{id}]`; POST `/{id}/payments` | Dívidas com estimativa de quitação; pagamento vira despesa paga |
| GET/POST/PUT/DELETE | `/api/finance/savings[/{id}]`; POST/DELETE `/{id}/moves[/{moveId}]` | Caixinhas com valor mensal sugerido |
| GET    | `/api/studies/overview` | Semana × meta, revisões pendentes, entregas em 30 dias, 8 semanas, lacunas |
| GET/POST/PUT/DELETE | `/api/studies/subjects[/{id}]`; POST `/subjects/programming-areas` | Disciplinas e áreas de estudo |
| GET/POST/PUT/DELETE | `/api/studies/assessments[/{id}]` | Provas e trabalhos (peso, nota, nota máxima) |
| GET/POST/PUT/DELETE | `/api/studies/sessions[/{id}]` | Sessões (opção de agendar revisões em 1, 7 e 30 dias) |
| GET    | `/api/studies/reviews`; POST `/reviews/{id}/complete` | Revisões vencidas / marcar feita |
| GET/POST/PUT/DELETE | `/api/studies/materials[/{id}]` | Materiais com link |
| GET    | `/api/career/overview` | Lacunas, projetos, certificações, salário atual × pretendido |
| GET/POST/PUT/DELETE | `/api/career/skills[/{id}]` | Competências (nível 1–5 com histórico) |
| GET/POST/PUT/DELETE | `/api/career/entries[/{id}]?kind=` | Projetos, certificações, cursos, experiências, conquistas, entrevistas |
| GET/POST/PUT/DELETE | `/api/career/salaries[/{id}]` | Histórico salarial (recebido/pretendido) |
| GET    | `/api/health/overview`; PUT `/api/health/settings` | Treinos e sono da semana; referências opcionais |
| GET/POST/PUT/DELETE | `/api/health/workouts[/{id}]` | Treinos |
| GET/PUT/DELETE | `/api/health/sleep`, `/api/health/sleep/{id}` | Sono (uma noite por data; PUT substitui) |
| GET/POST/PUT/DELETE | `/api/journal/entries[/{id}]?kind=&q=&from=&to=`; GET `/api/journal/insights` | Diário e médias de humor/energia |
| GET/POST/PUT/DELETE | `/api/decisions[/{id}]?status=` | Decisões: contexto, alternativas, decisão, revisão; fatos separados de interpretação |

Inteligência artificial (Fase 4) — mesmas regras:

| Método | Rota | Descrição |
|--------|------|-----------|
| GET    | `/api/reviews?period=WEEK\|MONTH&date=` | Revisão do período (segunda a domingo ou mês) com o período anterior; só dados registrados |
| GET    | `/api/assistant/status` | Se a IA está configurada no servidor e qual modelo |
| POST   | `/api/assistant/chat` | `{conversationId?, message}` → resposta, ferramentas consultadas e ações propostas |
| GET/DELETE | `/api/assistant/conversations[/{id}]` | Conversas (só o texto visível é guardado) |
| GET    | `/api/assistant/actions?status=` | Ações propostas pelo assistente |
| POST   | `/api/assistant/actions/{id}/confirm`, `/reject` | Executa (com as regras normais) ou recusa a ação |
| GET/POST/PUT/DELETE | `/api/assistant/memories[/{id}]` | Memória estruturada (fatos curtos, editáveis) |

### Assistente com IA

- Provedor: Anthropic (SDK oficial Java), modelo `claude-opus-5-5` por padrão. Configuração em `.env`:
  `ANTHROPIC_API_KEY`, `ASSISTANT_MODEL`, `ASSISTANT_EFFORT`, `ASSISTANT_MAX_MESSAGES_PER_HOUR`.
- A chave fica só no backend. Sem ela, `/api/assistant/chat` responde 503 `AI_NOT_CONFIGURED`.
- **Privacidade:** ao conversar, os dados que o assistente consultar para responder são enviados à Anthropic.
- O modelo não acessa o banco nem gera SQL: ele pede ferramentas internas (somente leitura) que chamam os
  serviços de cada módulo com o usuário autenticado. Criar/planejar tarefa e guardar memória viram
  **propostas** que só são executadas quando você confirma.
- Teste local da interface sem chave (roteiro fixo, sem IA, só em dev):
  `DEV_SCRIPTED_AI=true ./mvnw spring-boot:test-run`.

Telegram (Fase 5):

| Método | Rota | Descrição |
|--------|------|-----------|
| GET    | `/api/telegram/status` | Bot configurado? Conta vinculada? Preferências do resumo |
| POST   | `/api/telegram/pairing-code` | Código de uso único (10 min) e link `t.me/<bot>?start=<código>` |
| PUT    | `/api/telegram/settings` | `{notifyDaily, dailyHour}` |
| DELETE | `/api/telegram/link` | Desvincula o chat |

### Bot do Telegram

1. Crie um bot no @BotFather e coloque o token em `TELEGRAM_BOT_TOKEN` no `.env` (nunca no repositório).
2. Reinicie o backend: ele usa long polling (`getUpdates`), sem URL pública nem webhook.
3. No Web App, Configurações › Telegram › Gerar código, e envie `/start CÓDIGO` ao bot (ou use o link).

Comandos: `/hoje`, `/tarefas` (botões para concluir), `/nova <texto>`, `/semana`, `/notificacoes [hora]`,
`/novaconversa`, `/sair`. Texto livre vai para o assistente (se a IA estiver ativa); propostas chegam com
botões Confirmar/Recusar. Só chats privados; grupos são recusados. O resumo diário sai na hora escolhida, no
fuso da conta.

Evolução (Fase 6):

| Método | Rota | Descrição |
|--------|------|-----------|
| POST   | `/api/finance/import/preview` | `{content, dateColumn?, descriptionColumn?, amountColumn?, positiveIsExpense}` → prévia (nada é gravado) |
| POST   | `/api/finance/import` | Linhas aprovadas viram lançamentos pagos; duplicados são ignorados |
| GET    | `/api/reports/trends?weeks=4..26` | Séries semanais: tarefas, estudo, treinos, sono, humor/energia, pago/recebido |
| GET    | `/api/reports/finance?months=3..12` | Despesas por categoria e totais por mês |
| GET    | `/api/reports/patterns?days=30..365` | Associações (humor/energia/tarefas × sono e treino) com amostra mínima de 5 dias por grupo |

O painel (`/api/dashboard`) também recebe alertas de finanças (contas vencidas/próximas, limite estourado),
estudos (provas em 3 dias, revisões) e decisões a revisar. Saúde não gera alertas, de propósito.

Erros seguem o padrão RFC 9457 (`application/problem+json`) com um campo `code` estável e, em validações, `errors` por campo.

## Carregar um plano financeiro (script)

`scripts/carregar_plano.py` lê um arquivo JSON e cria pela API, com o seu login, categorias, lançamentos
previstos, metas e caixinhas. A senha é pedida no terminal e não fica salva. Rodar de novo não duplica nada:
o que já existe é pulado, e nada é apagado ou alterado.

```bash
python3 scripts/carregar_plano.py --url http://localhost:8081 --email voce@exemplo.com --dry-run dados-pessoais/plano.json
```

Tire `--dry-run` para gravar. Formato do JSON: chaves `categories`, `goals`, `savings` e `transactions`, com os
mesmos campos da API (`savings[].goal` liga a caixinha a uma meta pelo título). Guarde os arquivos de dados em
`dados-pessoais/`, que é ignorado pelo git.

## Versão para Windows (zip)

Um único `.jar` com API, telas e PostgreSQL embarcado (perfil Maven `desktop`, classe
`DesktopApplication`). No Windows só precisa do Java 21. Gere o zip com:

```bash
./scripts/empacotar-desktop.sh
```

Saída: `backend/target/desktop/AssistenteCG-windows.zip`, com o `.jar`, `Iniciar-Assistente-CG.bat`,
`LEIA-ME.txt` e `config.properties.exemplo` (fontes em `desktop/windows/`).

- Os dados ficam em `%USERPROFILE%\AssistenteCG`: banco em `db\`, segredo dos tokens gerado na primeira
  execução e `config.properties` opcional para porta, chave da IA e token do Telegram.
- O app atende só em `127.0.0.1:8081` e abre o navegador sozinho.
- O mesmo `.jar` roda no Linux x64.
- Testado no Linux (cadastro, carga do plano, reinício com dados preservados, troca de porta pelo
  `config.properties`). No Windows real ainda não foi testado.

## Cloudflare Workers (em migração)

A pasta `worker/` tem uma versão do backend em TypeScript para o plano gratuito da Cloudflare (Workers + D1).
Já cobre login, conta, finanças, tarefas, objetivos, painel, Telegram (webhook) e o assistente com IA; os demais
módulos vêm nas próximas fases. Veja
[worker/README.md](worker/README.md) para rodar, testar e publicar.

## Deploy no Render

O repositório tem um `Dockerfile` (imagem única: o Spring Boot serve a API em `/api` e o frontend Angular já
compilado) e um Blueprint `render.yaml` (web service Docker + PostgreSQL gerenciado, região Virginia).

1. No Render: **New › Blueprint**, escolha este repositório. O Render cria o banco e o serviço, gera o
   `APP_JWT_SECRET` e liga as variáveis do banco (`DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USERNAME`, `DB_PASSWORD`).
2. Abra a URL `https://<serviço>.onrender.com` e **crie sua conta imediatamente** (o cadastro fica aberto até você
   fechá-lo).
3. No painel do serviço, em *Environment*, mude `APP_REGISTRATION_ENABLED` para `false`.
4. Opcional, no mesmo lugar: `ANTHROPIC_API_KEY` (assistente) e `TELEGRAM_BOT_TOKEN` (bot).

Cada push na `main` gera um novo deploy. A imagem não roda testes; rode-os antes do push.

**Planos.** O `render.yaml` usa os planos gratuitos, que servem para experimentar, não para uso diário:

- o web service gratuito hiberna após ~15 min sem acesso (a primeira abertura seguinte demora ~1 min) e, enquanto
  hiberna, o bot do Telegram não responde e o resumo diário não sai;
- o PostgreSQL gratuito **expira 30 dias após a criação** (os dados são apagados) e não tem backup.

Para uso real, troque no painel o serviço para *Starter* e o banco para *Basic* (planos pagos, com backup diário).

Rodar a imagem localmente (requer Docker): `docker build -t assistente-cg .` e
`docker run -p 8080:8080 --env-file .env assistente-cg` (o `.env` precisa de `DB_URL` acessível pelo container).

## Backup e restauração (Docker)

```bash
mkdir -p backups && docker compose exec -T postgres pg_dump -U assistente -Fc assistente_cg > backups/assistente-$(date +%F).dump
```

```bash
docker compose exec -T postgres pg_restore -U assistente -d assistente_cg --clean --if-exists < backups/ARQUIVO.dump
```

`backups/` está no `.gitignore`. A restauração com `--clean` substitui os dados atuais.

## Segurança — resumo

- Senhas com BCrypt (custo 12); hash nunca sai da API.
- Access token JWT de 15 min só em memória no navegador; sessão via refresh token opaco em cookie
  `HttpOnly` + `SameSite=Strict` + `Secure` (em produção), com rotação e detecção de reuso.
- Refresh tokens armazenados apenas como hash SHA-256.
- Limite de tentativas de login; resposta idêntica para e-mail inexistente e senha errada.
- Segredos só em variáveis de ambiente; nada de tokens no frontend ou no repositório.
- Logs sem senhas, tokens ou corpos de requisição (inclusive erros do provedor de IA).
- Telegram: token só no servidor; código de pareamento guardado só como hash, uso único, expira em 10 min;
  5 tentativas erradas por chat por hora; mensagens não são logadas.
- Content-Security-Policy: `default-src 'none'` na API; no frontend, só recursos da própria origem (sem scripts
  inline, exceto o `onload` do CSS liberado por hash).
- IA: chave só no servidor, ferramentas internas sem SQL, ações sensíveis só com confirmação, limite de mensagens por hora.
