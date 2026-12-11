# Arquitetura

## Visão geral

```
Navegador (Angular) ──HTTPS──►  API Spring Boot (monólito modular)  ──►  PostgreSQL
                                     ▲
Telegram (Fase 5) ──webhook──────────┘   mesma camada de serviços, mesmos dados
Assistente IA (Fase 4) ── usa apenas serviços internos (ferramentas), nunca SQL direto
```

O banco é a fonte oficial dos dados. Web, Telegram e IA passam pelos mesmos serviços, com as mesmas regras
de negócio, validação e permissões.

## Backend — monólito modular

Pacote raiz `br.com.chg.assistente`. Cada domínio é um pacote de topo; o código compartilhado fica em `shared`.

| Pacote | Responsabilidade | Fase |
|--------|------------------|------|
| `shared.config` | Segurança HTTP, JWT, CORS, codificador de senhas, propriedades | 1 |
| `shared.web` | `ApiException` e tratamento global de erros (problem+json) | 1 |
| `shared.security` | Usuário atual a partir do JWT, cookie de sessão | 1 |
| `shared.privacy` | Exportação de dados pessoais (cada módulo contribui) | 1 |
| `users` | Conta, perfil, fuso horário, exclusão | 1 |
| `auth` | Cadastro, login, sessões (refresh tokens), troca de senha, limite de tentativas | 1 |
| `shared.domain` | `OwnedEntity` (id, dono, auditoria, versão), áreas da vida, dias da semana, intervalos | 2 |
| `tasks` | Tarefas, recorrência, prioridades do dia | 2 |
| `planning` | Compromissos, rotina recorrente, exceções, expansão de ocorrências | 2 |
| `habits` | Hábitos, marcações, estatísticas | 2 |
| `goals`, `images` | Objetivos, marcos, Vision Board, imagens validadas | 2 |
| `dashboard` | Agregação de leitura do dia (somente leitura, usa os serviços dos outros módulos) | 2 |
| `finance` | Lançamentos previsto × pago, categorias, limites, dívidas, caixinhas, resumo | 3 |
| `studies` | Disciplinas, avaliações, sessões, revisões espaçadas, materiais | 3 |
| `career` | Competências com histórico, trajetória/portfólio, salário | 3 |
| `health` | Treinos, sono, referências opcionais | 3 |
| `journal`, `decisions` | Diário pessoal; registro e revisão de decisões | 3 |
| `reviews` | Revisão semanal/mensal determinística (somente leitura) | 4 |
| `assistant` | IA com provedor substituível (`AiProvider`), ferramentas internas, ações confirmadas, memória | 4 |
| `reports` | Tendências, finanças por categoria e padrões (somente leitura, determinístico) | 6 |
| `telegram` | Bot (long polling), pareamento, comandos, resumo diário; usa os serviços dos outros módulos | 5 |

### Regras de dependência

- Um módulo expõe serviços e DTOs; outros módulos não acessam seus repositórios.
- `auth` depende de `users`; `users` não depende de `auth`.
- Inversão de dependência quando a seta apontaria para trás: `goals` define a porta `GoalTaskStats`, que `tasks`
  implementa (`GoalTaskStatsAdapter`); assim `goals` não conhece `tasks`.
- Alertas do painel: `dashboard` define a porta `AlertSource`; `finance`, `studies` e `decisions` a implementam.
  O painel recebe todas as implementações por injeção e não conhece esses módulos.
- Assistente: o modelo só conversa com `AssistantTools`, que chama serviços públicos dos módulos com o id do
  usuário autenticado (nunca escolhido pelo modelo). Escrita passa por `ActionService`: proposta validada,
  status PENDING, execução só em `confirm`. O SDK da Anthropic fica isolado em `AnthropicProvider`.
- Propriedade dos dados: toda busca é `findByIdAndUserId`; recurso de outro usuário responde 404.
- Dados pessoais: todo módulo que guarda dados do usuário implementa `PersonalDataExporter` e referencia
  `users(id)` com `ON DELETE CASCADE`, garantindo que exportação e exclusão de conta continuem completas.

### Persistência

- Flyway versiona o schema (`backend/src/main/resources/db/migration`). Hibernate só valida (`ddl-auto: validate`).
- IDs UUID gerados na aplicação. Instantes técnicos em `TIMESTAMPTZ` (UTC).
- Datas e horários de calendário (prazo, compromisso, marcação de hábito) são valores “de parede” (`DATE`/`TIME`),
  interpretados no fuso do perfil; “hoje” é sempre `UserService.today(userId)`. Por isso não se usa
  `hibernate.jdbc.time_zone`, que converteria `TIME` entre fusos.
- Bloqueio otimista (`@Version`) em entidades editáveis.

### Autenticação

1. Login/cadastro → API devolve **access token JWT (HS256, 15 min)** no corpo e define o cookie
   `cg_refresh` (token opaco aleatório de 256 bits, `HttpOnly`, `SameSite=Strict`, `Path=/api/auth`).
2. O frontend guarda o access token só em memória e o envia como `Authorization: Bearer`.
3. Ao receber 401, o frontend chama `/api/auth/refresh` (uma chamada compartilhada) e repete a requisição.
4. Cada refresh **rotaciona** o token. Tokens da mesma sessão formam uma família; apresentar um token já
   trocado revoga a família inteira (proteção contra roubo de cookie).
5. Trocar a senha ou “encerrar todas as sessões” revoga todos os refresh tokens.

Limitação conhecida: um access token já emitido continua válido até expirar (≤ 15 min) após logout ou troca de senha.
Conta excluída é recusada imediatamente (o serviço confere a existência do usuário).

CSRF: a API não usa sessão nem cookies de autenticação além do refresh, que é `SameSite=Strict` e restrito a `/api/auth`.

### Erros

`ApiException(status, code, message)` → `application/problem+json` com `code` estável (ex.: `EMAIL_IN_USE`,
`INVALID_CREDENTIALS`, `TOO_MANY_ATTEMPTS`) e mensagem em pt-BR. Erros inesperados retornam 500 genérico e
são logados sem dados sensíveis.

## Frontend

```
src/app/
├── core/            serviços singleton: api (erros), auth (estado, interceptor, guards), theme, users, ui (toasts, datas)
├── layout/          shell com sidebar responsiva
└── features/        uma pasta por módulo (auth, dashboard, settings, …), componentes standalone com lazy loading
```

- Estado com signals; componentes `OnPush`; aplicação zoneless.
- Sessão restaurada no `provideAppInitializer` antes da primeira navegação.
- Somente módulos implementados aparecem na navegação — nenhuma ação simulada.
- Design: minimalismo editorial; tokens de cor/tipografia em `src/styles.scss`; tema claro/escuro/sistema.
- Fontes (Inter, Newsreader) empacotadas via `@fontsource` — sem chamadas a CDNs externas.

## Testes

- Backend: testes de unidade puros + testes de integração com o contexto Spring completo, MockMvc e
  PostgreSQL 18 real embarcado (`io.zonky.test:embedded-postgres`), executando as migrations Flyway.
- Frontend: Vitest via `ng test` (interceptor de autenticação, utilitários, validação de redirecionamento).

## Decisões registradas

| Decisão | Motivo | Reversível? |
|---------|--------|-------------|
| Spring Boot 4.1 / Java 21 | Versão atual com suporte; Java 21 é o LTS instalado | Sim |
| Angular 21 (não 22) | Angular 22 exige Node ≥ 22.22.3; a máquina tem 22.22.1. Atualizar Node permite migrar | Sim |
| JWT HS256 com segredo local | Um único serviço emite e valida; sem infraestrutura extra | Sim (trocar por RS256/JWKs) |
| Refresh token opaco em cookie | Token de longa duração inacessível a JavaScript (mitiga XSS) | Sim |
| Limitador de login em memória | Instância única; trocar por armazenamento compartilhado se escalar | Sim |
| PostgreSQL embarcado para testes/dev | Docker indisponível para o usuário atual; testes usam PostgreSQL real, não H2 | Sim |
| `.npmrc` com `legacy-peer-deps` | Contorna bug do npm (`edgesOut`) na resolução de peers do Vitest | Sim |
| Recorrência de agenda expandida em consulta | Sem linhas por ocorrência; exceções em tabela própria | Sim |
| Imagens em `bytea` com verificação de assinatura | Backup único e sem serviço extra; tipo validado pelo conteúdo, não pela extensão | Sim |
| Revisão semanal na Fase 4 | Faz mais sentido com análise da IA sobre os dados reais | Sim |
| Revisão calculada sem IA | Números são fatos verificáveis; a IA só interpreta quando pedida | Sim |
| Anthropic via SDK oficial, laço de ferramentas manual | Permite bloquear escrita até a confirmação humana; provedor isolado atrás de `AiProvider` | Sim |
| Só texto visível persistido | Evita guardar blocos internos do provedor; reenvio sem raciocínio antigo é aceito pela API | Sim |
| Requisição síncrona, sem streaming | Simplicidade; timeout de 3 min | Sim (trocar por SSE) |
| Telegram por long polling | Não exige domínio público, TLS nem segredo de webhook; uma instância | Sim (webhook com `secret_token`) |
| Código de pareamento curto + hash | Fácil de digitar; uso único, 10 min e limite de tentativas compensam o tamanho | Sim |
| Importação CSV em duas etapas | O usuário vê e escolhe as linhas antes; o servidor revalida e ignora duplicados | Sim |
| Lançamento importado = pago | Extrato registra o que já aconteceu; nunca vira valor previsto | Sim |
| Padrões com amostra mínima e sem causalidade | Evita conclusões sobre poucos dias; o escopo pede separar fato de interpretação | Sim |
| Mensagens do Telegram em texto puro | Evita escapar Markdown/HTML de dados do usuário | Sim |
| Valor previsto e pago em colunas separadas | O escopo exige distinguir registrado, previsto e pago; `paid_amount`/`paid_date` são nulos juntos (CHECK) | Sim |
| Juros de dívida não automáticos | Sem extrato bancário, lançar juros estimados criaria dado inventado | Sim |
| Saúde sem alertas nem sequências | O escopo pede evitar cobrança excessiva | Sim |
| Decisão: `outcome` (fatos) ≠ `lessons` (interpretação) | Separar fato de interpretação, como pede o escopo | Sim |
