# Progresso

## Fase 1 — Fundação ✅ (2026-12-11)

**Implementado**

- Monorepo `backend/` + `frontend/`, `docker-compose.yml`, `.env.example`, `.gitignore`.
- API Spring Boot 4.1 com PostgreSQL + Flyway (migration `V1__users_and_auth.sql`).
- Autenticação: cadastro, login, refresh com rotação e detecção de reuso, logout, logout em todos os dispositivos,
  troca de senha, listagem de sessões, limite de tentativas, cadastro desativável.
- Perfil (nome, fuso horário), exportação de dados (JSON) e exclusão de conta com confirmação por senha.
- Tratamento global de erros (problem+json), validação no backend e no frontend.
- Web App Angular 21: login, cadastro, shell com sidebar responsiva, painel inicial honesto (sem dados inventados),
  configurações (perfil, aparência, segurança, sessões, privacidade), tema claro/escuro/sistema, toasts acessíveis.

**Testes**

- Backend: 26 testes (unidade + integração com PostgreSQL real) — todos passando.
- Frontend: 13 testes Vitest — todos passando. Build de produção sem erros.
- Fluxos verificados manualmente no navegador: cadastro, login com senha errada/certa, persistência da sessão ao
  recarregar, edição de perfil, troca de tema, menu mobile, logout, proteção de rotas.

**Limitações**

- Access token permanece válido por até 15 min após logout/troca de senha.
- Limitador de tentativas em memória (adequado a uma instância).
- Sem envio de e-mail: não há recuperação de senha por e-mail. Para redefinir, é preciso acesso ao banco.
- Deploy/produção: ver a seção "Deploy" no fim deste arquivo.

## Fase 2 — Organização pessoal ✅ (2026-12-11)

**Implementado**

- Migration `V2__personal_organization.sql`: tarefas, prioridades diárias, compromissos e exceções, hábitos e
  marcações, objetivos, marcos e imagens.
- **Tarefas**: importância × urgência (quadrantes), área da vida, data planejada e prazo, estimativa, recorrência
  (diária, dias úteis, semanal, mensal — a próxima ocorrência nasce ao concluir, uma única vez), vínculo a objetivo,
  visões Hoje/Próximas/Atrasadas/Sem data/Todas/Concluídas, até **3 prioridades por dia**.
- **Agenda**: compromissos fixos, flexíveis e blocos de tempo (podem apontar para uma tarefa), dia inteiro ou com
  horário, repetição semanal por dias com data final opcional, cancelar uma única ocorrência ou excluir a série,
  vistas dia/semana/mês e carga de horas por dia.
- **Hábitos**: dias programados, marcação por dia, consistência e sequência em 28 dias (hoje só conta depois de
  cumprido), arquivar sem perder histórico.
- **Objetivos / Vision Board**: por ano e categoria, motivação, prazo, métrica (inicial/atual/meta) ou progresso
  por marcos, imagem própria, tarefas vinculadas e aviso de objetivo **sem plano**.
- **Painel** com dados reais (`/api/dashboard`): prioridades, agenda e carga do dia, tarefas de hoje e atrasadas,
  hábitos de hoje, últimos 7 dias, objetivos e alertas (atrasos, dia sobrecarregado > 10 h, sem prioridades,
  objetivos sem plano ou com prazo vencido).
- Datas de calendário sempre no fuso do perfil; exportação LGPD e exclusão de conta cobrem os novos módulos.

**Testes**

- Backend: 48 testes (unidade + integração com PostgreSQL real) — todos passando. Inclui isolamento entre
  usuários, limites de validação, recorrência, exceções de agenda, estatísticas de hábitos e tipo real de imagem.
- Frontend: 21 testes Vitest — todos passando. Build de produção sem erros.
- Verificado no navegador: tarefas (criação rápida, edição, prioridade ★, concluir), agenda (rotina seg–sex,
  semana seguinte, cancelar uma ocorrência, mês), hábitos (criar, marcar), objetivos (métrica, marco, tarefa
  vinculada, envio de imagem), painel com dados, layout mobile.

**Limitações**

- A **revisão semanal** foi adiada para a Fase 4, onde a IA pode analisar a semana com dados reais.
- Recorrência de compromissos só semanal (sem “a cada 2 semanas” ou mensal); recorrência de tarefas gera a
  próxima ao concluir, não antecipadamente.
- Sem arrastar e soltar na agenda; sem notificações (Fase 5).
- Imagens ficam no banco (simples para backup); volume alto pediria armazenamento de objetos.

## Fase 3 — Desenvolvimento pessoal ✅ (2026-12-11)

### Implementado

- **Finanças** (`/financas`): receitas e despesas com **valor previsto** e **valor/data efetivamente pagos**
  separados; status pago/pendente/atrasado; categorias personalizadas (conjunto básico só quando pedido);
  despesas fixas copiáveis para o mês seguinte (idempotente, dia ajustado ao tamanho do mês); limites por
  categoria e mês; dívidas com saldo, juros ao mês e estimativa de quitação (avisa quando o pagamento não cobre os
  juros); caixinhas (reserva, meta, compra) com depósitos/retiradas e valor mensal sugerido para o prazo; resumo
  mensal com saldo realizado × projetado, gastos por categoria, histórico de 6 meses e contas dos próximos 7 dias.
  Nenhuma recomendação de investimento, nenhuma conexão bancária, nenhuma senha bancária.
- **Estudos** (`/estudos`): disciplinas e áreas (as áreas de programação do escopo podem ser criadas com um clique,
  sem nível pré-preenchido), provas/trabalhos com peso e nota (média ponderada 0–10), sessões de estudo, meta
  semanal em minutos, revisões espaçadas (1, 7, 30 dias), materiais com link e visão de 8 semanas.
- **Carreira** (`/carreira`): competências técnicas/comportamentais com nível 1–5 e histórico de autoavaliação,
  projetos/certificações/cursos/experiências/conquistas/preparação de entrevistas com marcação de portfólio e
  histórico de salário recebido × pretendido (salário futuro não conta como atual).
- **Saúde** (`/saude`): treinos e sono com referências opcionais. Sem sequência, sem alerta e sem cobrança —
  conforme o escopo.
- **Diário** (`/diario`): registros por tipo, humor e energia opcionais, busca por texto, médias de 30 dias.
- **Decisões** (`/decisoes`): contexto, problema, alternativas, decisão, justificativa e data de revisão; na
  revisão, **o que aconteceu (fatos)** fica em campo separado de **o que se conclui (interpretação)**. O backend
  exige a descrição da decisão para marcá-la como decidida e o resultado para marcá-la como revisada.
- **Painel**: alertas de contas vencidas/próximas, limite de categoria estourado, provas em até 3 dias, avaliações
  vencidas sem registro, revisões de estudo e decisões na data de revisão (porta `AlertSource`).
- Exportação de dados inclui todas as novas seções; exclusão de conta remove tudo em cascata.

### Testes

- Backend: 66 testes (unitários de quitação de dívida + integração por módulo: regras, validação, isolamento
  entre usuários, exportação, alertas no painel), PostgreSQL real embarcado.
- Frontend: 24 testes (Vitest), incluindo formatação monetária e navegação entre meses.
- Verificação no navegador (dev local): categorias e limite, lançamento pago e fixo, caixinha com valor mensal
  sugerido, dívida com aviso de juros, áreas de programação, sessão com revisões, competência, salário, treino,
  sono, diário, decisão com revisão vencida e alertas no painel.

### Limitações conhecidas

- Juros de dívidas não são lançados automaticamente; o saldo é o que o usuário informa e os pagamentos abatem.
- A estimativa de quitação assume juros e pagamento constantes.
- Busca do diário é por substring nos últimos 90 dias (sem índice full-text).
- Revisão semanal/mensal entregue na Fase 4.

## Fase 4 — Inteligência artificial ✅ (2026-12-11)

### Implementado

- **Revisão semanal/mensal** (`/revisao`, `GET /api/reviews`): tarefas concluídas/criadas, hábitos (cumpridos ÷
  programados), agenda, dinheiro efetivamente pago/recebido (e total do mês), estudos, treinos e sono, humor,
  decisões e objetivos, com comparação ao período anterior e uma lista objetiva do que pede atenção. Campos sem
  registro ficam vazios, nunca zero inventado.
- **Assistente** (`/assistente`): conversas com histórico, sugestões, nome das fontes consultadas em cada resposta.
  - Provedor substituível (`AiProvider`); adaptador Anthropic com SDK oficial, `claude-opus-5-5`, esforço
    configurável e fallback do servidor em caso de recusa.
  - 13 ferramentas internas de leitura (painel, tarefas, agenda, finanças, estudos, carreira, saúde, diário,
    objetivos, hábitos, decisões, revisão, memória) e 3 de proposta (criar tarefa, planejar tarefa, guardar memória).
  - Ações propostas ficam pendentes e só executam com confirmação, usando as mesmas validações das telas.
  - Memória estruturada (preferência, fato, rotina, contexto), visível, editável, limite de 100 itens.
  - Instruções do sistema: dados antes de afirmar, fato × interpretação, sem recomendação de investimento sem
    contexto, sem operação financeira, saúde sem cobrança, texto das ferramentas tratado como dado.
  - Limite de mensagens por hora por usuário; erros do provedor viram mensagens claras (sem vazar conteúdo em log).
- Exportação de dados inclui conversas, mensagens, memória e ações.

### Testes

- Backend: 75 testes (9 novos). O assistente é testado com um provedor roteirizado: leitura de dados reais via
  ferramentas, proposta sem execução, confirmação/recusa, conflito ao confirmar duas vezes, isolamento entre
  usuários, histórico, erros de ferramenta, limite de rodadas, recusa do modelo, falha do provedor, memória no
  prompt, exportação e modo desativado. O corpo enviado à Anthropic é verificado sem rede.
- Frontend: 28 testes (rotas da API do assistente e da revisão, comparação com período anterior).
- Navegador: conversa, proposta e confirmação (com `DEV_SCRIPTED_AI`), memória, revisão semanal e mensal.

### Limitações conhecidas

- Nenhuma chamada real à API da Anthropic foi feita nos testes (sem chave no ambiente e para não gerar custo).
  O formato da requisição é verificado localmente; a primeira conversa real deve ser acompanhada.
- Resposta não é transmitida em streaming: a interface espera a resposta completa (pode levar até ~1 min).
- O limite de mensagens por hora fica em memória (instância única).
- Entre mensagens só o texto visível volta ao modelo; o raciocínio interno de turnos anteriores não é reenviado.

## Fase 5 — Telegram ✅ (2026-12-11)

### Implementado

- Bot por long polling (`getUpdates` numa thread própria, com backoff), ativado só com `TELEGRAM_BOT_TOKEN`.
- Pareamento: código de 10 caracteres sem caracteres ambíguos, uso único, 10 minutos, guardado só como SHA-256;
  link direto `t.me/<bot>?start=<código>`; limite de 5 tentativas erradas por chat por hora; só chat privado;
  uma conta ↔ um chat.
- Comandos: `/hoje`, `/tarefas` (concluir por botão), `/nova`, `/semana`, `/notificacoes`, `/novaconversa`, `/sair`
  (com confirmação por botão).
- Conversa: texto livre vai ao mesmo `AssistantService` do Web App (mesma conversa visível no app); propostas
  chegam com botões Confirmar/Recusar e só executam no clique.
- Notificação: resumo do dia no horário escolhido (fuso da conta), uma vez por dia, com tolerância de 3 h.
- Sincronização: não há cópia de dados; bot e Web App usam os mesmos serviços e o mesmo banco.
- Tela em Configurações › Telegram (estado desativado, código, preferências, desvincular). Exportação inclui o vínculo.

### Testes

- Backend: 85 testes (10 novos): pareamento (código errado, uso único, grupo recusado, conta já vinculada),
  bloqueio por tentativas, comandos com dados reais, tarefa de outra conta (404), botão de chat não vinculado,
  conversa com IA e confirmação por botão, continuidade/troca de conversa, preferências, resumo diário (uma vez
  por dia), desvínculo, exportação, modo desativado; cliente HTTP contra servidor local que imita a Bot API
  (formato das chamadas e erros sem o token).
- Frontend: 29 testes. Navegador: estado "não configurado" em Configurações.

### Limitações conhecidas

- Não houve teste com um bot real (sem token no ambiente). O formato das chamadas foi verificado contra um
  servidor local.
- Atualizações são tratadas uma por vez: uma pergunta ao assistente segura os comandos seguintes até responder.
- O limite de tentativas de pareamento fica em memória (instância única).
- A tela de chat vinculado só foi verificada por testes, não no navegador.

## Fase 6 — Evolução ⚠️ parcial (2026-12-11)

### Implementado

- **Importação de extrato CSV** (Finanças › Importar extrato CSV): detecta separador, cabeçalho, colunas de data,
  descrição e valor (ignora "saldo"), datas `dd/MM/aaaa`, `aaaa-MM-dd`, `dd/MM/aa` (validação estrita: 31/02 é erro)
  e números `1.234,56`, `1234.56`, `R$`, parênteses e sinal no fim. Arquivos em Windows-1252 são lidos no navegador.
  Prévia sem gravar nada, troca manual de colunas, opção "positivos são gastos" (fatura de cartão), categoria
  para despesas e receitas, seleção linha a linha. Cada linha vira lançamento **pago** (valor e data efetivos).
  Duplicados (mesmo tipo, data, valor e descrição de um pagamento existente) são marcados e ignorados de novo
  no servidor. Datas futuras são recusadas. Limite: 1 MB e 2000 linhas.
- **Relatórios** (`/relatorios`): tendências semanais (8/12/26 semanas) de tarefas, estudo, treinos, sono, humor e
  valor pago; despesas por categoria em 6 meses (top 7 + "Outras").
- **Análise de padrões**: humor e energia × sono (≥ 7 h) e treino; tarefas × sono e treino. Só aparece com pelo
  menos 5 dias em cada grupo; o restante fica listado como amostra insuficiente. Sempre descrito como associação,
  não causa.
- Assistente ganhou as ferramentas de leitura `get_trends` e `get_patterns`.

### Testes

- Backend: 93 testes (8 novos): leitor CSV (formatos BR e ISO, aspas, datas inválidas, números), prévia sem
  gravação, duplicados na prévia e na importação, reimportação sem duplicar, inversão de sinal, categoria
  incompatível, data futura, tendências e finanças com dados reais, padrões com e sem amostra suficiente.
- Frontend: 31 testes (endpoints e leitura UTF-8/Windows-1252).
- Navegador: relatórios com dados reais do banco local; importação (prévia, importação e reimportação marcada
  como duplicada).

### Não feito / bloqueado

- **Google Agenda**: exige um projeto no Google Cloud com OAuth (client id/secret e tela de consentimento), que só
  o usuário pode criar. Nada foi simulado. Próximo passo sugerido: importar `.ics` exportado do Google Agenda (sem
  OAuth) ou, com credenciais, sincronização somente leitura.
- Gráficos são barras simples em CSS; não há exportação de relatórios em PDF/planilha.

### Limitações conhecidas

- Padrões comparam médias de grupos; não controlam outros fatores (dia da semana, período, etc.).
- O sono é atribuído à data registrada na noite; humor do mesmo dia é comparado com essa noite.

## Deploy (Render) ✅ no ar em plano gratuito (2026-12-11)

### Implementado

- `Dockerfile` em três estágios (Node para o Angular, Maven para o backend, JRE para execução com usuário sem
  privilégios) e `.dockerignore` sem `.env`, `node_modules`, `target` e banco local.
- O Spring Boot serve o frontend: arquivos existentes direto; rotas do Angular sem extensão devolvem o
  `index.html`; `/api`, `/actuator` e `/error` nunca caem no `index.html`.
- CSP separada: API com `default-src 'none'`; frontend só com recursos da própria origem. O script de tema saiu do
  `index.html` para `theme-init.js`, e o `onload` que o Angular gera para o CSS é liberado por hash.
- Porta lida de `PORT` (Render) e banco por partes (`DB_HOST`/`DB_PORT`/`DB_NAME`), sem mudar o uso local.
- Blueprint `render.yaml`: web service Docker + PostgreSQL 18, planos gratuitos, banco sem acesso externo,
  `APP_JWT_SECRET` gerado pelo Render, cookie `Secure`.

### Testes

- Backend: 97 testes (4 novos: rotas do Angular servem o `index.html` com a CSP do frontend, raiz, API com CSP
  estrita e 404 sem cair no `index.html`, arquivo inexistente dá 404, escrita fora da API exige login).
- Jar de produção montado como no `Dockerfile` (frontend dentro de `static/`): `/`, `/financas` e `/api` conferidos.
- Navegador: frontend servido com a mesma CSP, sem violações; tema, fontes e CSS carregam.
- A imagem Docker não foi construída localmente (sem acesso ao Docker nesta máquina); o primeiro build foi no Render
  e passou: as 7 migrations rodaram no PostgreSQL 18 do Render, `/actuator/health` responde `UP`, o frontend abre
  com a CSP sem violações e a API responde 401 sem login.

### Limitações

- Planos gratuitos: serviço hiberna (Telegram e resumo diário param), banco expira em 30 dias. Ver README.
- No plano gratuito a aplicação levou ~3 min para iniciar (CPU pequena); cada volta da hibernação custa isso.
- `SERVER_FORWARD_HEADERS_STRATEGY=native` no Render: o Tomcat pega o IP do cliente do `X-Forwarded-For` e só
  confia em proxies de rede interna. Não foi verificado que os proxies do Render usem esses endereços; se o login
  passar a bloquear todo mundo junto após 5 erros, é este ponto.

## Cloudflare Workers — fase 1 ✅ (2026-12-11)

Objetivo: hospedar de graça, sem servidor que hiberna, com o Telegram por webhook. O Workers não roda Java, então o
backend está sendo reescrito em TypeScript na pasta `worker/`, com o mesmo contrato HTTP. O frontend não muda.

**Feito nesta fase:**
- Login, cadastro, refresh com rotação e detecção de reuso, logout, troca de senha, sessões, perfil e exclusão de
  conta. Senhas com PBKDF2.
- Finanças completas: categorias, lançamentos, fixos, limites, dívidas, caixinhas, resumo e importação de CSV.
- Exportação de perfil e finanças.
- Telas servidas pelo Worker, com a mesma CSP.
- Cron diário de limpeza.

**Testes:** typecheck e 29 testes (vitest), sendo 22 de API contra um `wrangler dev` com D1 vazio e 7 de unidade.
Também testado no navegador: cadastro, sessão mantida no reload, lançamento criado e resumo e caixinhas
renderizados.

**Não feito ainda:**
- Publicação: depende da conta Cloudflare do usuário (passo a passo em `worker/README.md`).
- Medir se o login cabe nos 10 ms de CPU do plano gratuito.

**Próximas fases:**
- Fase 2: tarefas, metas, painel e Telegram por webhook com cron do resumo diário.
- Fase 3: assistente com IA.
- Depois: hábitos, agenda, estudos, carreira, saúde, diário, decisões, relatórios e revisão.

## Cloudflare Workers — fase 2 ✅ (2026-12-11)

**Feito:**
- Tarefas: visões (hoje, próximas, atrasadas, sem data, abertas, concluídas), recorrência e as três prioridades do dia.
- Objetivos: CRUD, métrica com progresso, etapas e contagem de tarefas vinculadas. Imagens ainda não.
- Painel do dia com carga e alertas de tarefas, objetivos e finanças. Agenda e hábitos vêm vazios.
- Telegram por webhook com segredo no cabeçalho e deduplicação de updates. Inclui vínculo por código de uso único,
  bloqueio após 5 erros por hora e os comandos /hoje, /tarefas (botão concluir), /nova, /semana, /notificacoes e
  /sair (com confirmação).
- Resumo diário por cron a cada 15 minutos, no horário e fuso de cada usuário. Envia uma vez por dia, com janela
  de 3 horas.
- Script `worker/scripts/telegram-webhook.mjs` para registrar o webhook.

**Testes:** typecheck e 53 testes (vitest). São 24 testes novos de API e Telegram contra uma API do Telegram falsa
e o cron. Também testado no navegador: painel, tarefas (concluir recorrente), objetivos com progresso e a tela de
Telegram sem bot configurado.

**Não verificado:** o bot real do Telegram e o cron em produção. Isso depende da publicação na conta Cloudflare e de
um bot criado no @BotFather.

**Próximo:** fase 3, assistente com IA, depois os demais módulos.

## Cloudflare Workers — fase 3 ✅ (2026-12-11)

**Feito:**
- Assistente com IA no Worker pelo SDK oficial da Anthropic (`@anthropic-ai/sdk`). Usa `claude-opus-5-5`, esforço
  `medium` e fallback do servidor para recusas.
- Laço de ferramentas manual. A resposta do modelo volta sem alteração dentro da rodada; entre rodadas, só o texto
  visível.
- Ferramentas de leitura: hoje, tarefas, agenda (só tarefas), mês financeiro, objetivos e memórias. Ferramentas de
  proposta: criar tarefa, planejar tarefa e guardar memória.
- Toda proposta fica pendente até o usuário confirmar no app ou no Telegram. Confirmações simultâneas executam uma
  vez só.
- Conversas, memórias (até 100), limite de 30 mensagens por hora no D1 e exportação dos dados do assistente.
- Telegram: texto livre vai para o assistente; há /novaconversa e botões Confirmar/Recusar nas propostas.

**Testes:** typecheck e 63 testes, com uma API da Anthropic falsa; a real não é chamada. Também testado no
navegador com um Claude falso local: conversa, proposta, botão Confirmar e tarefa criada.

**Não verificado:** respostas do modelo real e custo por mensagem. Isso depende da `ANTHROPIC_API_KEY` na conta
publicada.

**Próximo:** agenda, hábitos, estudos, carreira, saúde, diário, decisões, relatórios, revisão e imagens.

## Cloudflare Workers — fase 4 ✅ (2026-12-11)

Motivo: as telas desses módulos mostravam "Recurso não encontrado." no site publicado, porque o Worker ainda não
tinha as rotas.

**Feito:**
- Migração `0004_life_modules.sql` com as tabelas de agenda, hábitos, diário, decisões, saúde, estudos e carreira.
- Rotas portadas da versão Java, com as mesmas mensagens e códigos de erro: `/api/events`, `/api/habits`,
  `/api/journal`, `/api/decisions`, `/api/health/*` (o `/api/health` público continua sendo o health check),
  `/api/studies/*`, `/api/career/*`, `/api/reviews` e `/api/reports/*`.
- Painel: compromissos do dia entram na carga, hábitos do dia e consistência semanal, alertas de provas, revisões
  de estudo e decisões a revisar.
- Exportação com agenda, hábitos, diário, decisões, saúde, estudos e carreira.
- Assistente: a ferramenta de agenda passa a trazer os compromissos.

**Testes:** typecheck e 74 testes (11 novos cobrindo todos os módulos portados).

**Ainda não feito:** imagens dos objetivos; o /semana do Telegram ainda não mostra estudos, treinos e hábitos.

## Cloudflare Workers — fase 5 ✅ (2026-12-12)

Pedido: cores por compromisso, tempo de deslocamento, Pomodoro, IA gratuita da Groq, conversa pelo Telegram
corrigida com imagens, e acompanhamento físico.

**Feito:**
- Migração `0005_colors_focus_body.sql`: `events.color`, `events.travel_before` e `events.travel_after`, e as tabelas
  `focus_sessions` e `body_measurements`.
- Agenda: 10 cores por compromisso (tons próprios nos temas claro e escuro) e deslocamento de ida e volta em minutos.
  A agenda mostra a hora de sair e o deslocamento entra na carga do dia (agenda e painel).
- Foco (`/foco`): Pomodoro 25/5/15 ajustável, pausa longa a cada 4 ciclos, tempo calculado pelo horário de término
  (aguenta aba em segundo plano e recarga), bipe e notificação opcional. Cada ciclo completo vira registro
  (`/api/focus/*`), ligado a uma tarefa ou matéria se quiser.
- Saúde: acompanhamento físico com peso, % de gordura, cintura, quadril, peito, braço e coxa; uma medida por dia,
  variação desde a primeira medida e gráfico de peso (`/api/health/body`).
- IA: provedor Groq (gratuito) além da Anthropic, com ferramentas no formato de chat completions e modelo de visão
  para imagens. Nova ferramenta `get_health`.
- Assistente na web: anexar imagem (reduzida no navegador para até 1600 px em JPEG).
- Telegram: respostas da IA em HTML (antes saíam com `**` e `#` crus), fotos com legenda vão para a IA, aviso claro
  para áudio, vídeo e figurinhas.

**Testes:** typecheck e 84 testes do Worker (10 novos, incluindo um Worker com a Groq falsa); 31 testes do
frontend. Conferido no navegador integrado com servidor local e Groq falsa: cor salva na agenda, ciclo de foco
registrado, medidas e gráfico, imagem anexada chegando ao modelo de visão, e nenhuma tela com rolagem lateral em
375 px.

**Para ligar em produção:** aplicar a migração 0005 e publicar (`npm run deploy`), e gravar `GROQ_API_KEY` com
`npx wrangler secret put GROQ_API_KEY`.

## Correção da Groq, logo e ajustes visuais ✅ (2026-12-12)

- **Erro 404 no assistente:** os modelos `llama-3.3-70b-versatile` e `meta-llama/llama-4-scout-17b-16e-instruct`
  foram desligados pela Groq no plano gratuito em 2026. Padrões trocados para `openai/gpt-oss-120b` (texto) e
  `qwen/qwen3.8-27b` (imagens). Modelo inexistente agora gera mensagem clara (`AI_MODEL_UNAVAILABLE`) e o pensamento
  entre `<think>` dos modelos Qwen não chega ao usuário.
- Ferramentas novas do assistente: `get_review`, `get_trends` e `get_patterns` (a tela de revisão já pedia
  `get_review`, que não existia no Worker).
- Logo: o dia como um arco sobre o horizonte, com o sol âmbar marcando o agora. Na barra lateral, no topo do celular,
  nas telas de entrada e cadastro e no favicon.
- Paleta: fundo verde-sálvia no tema claro e verde-tinta no escuro; item ativo do menu com barra de acento; rótulos
  sem caixa-alta.

**Testes:** 85 testes do Worker e 31 do frontend.

## Fase 6: logo, imagens dos objetivos e notificações no iPhone ✅ (2026-12-12)

- **Logo:** a arte do robô com "CG" enviada pelo usuário, em três recortes (completa nas telas de entrada, robô com CG
  no menu, rosto no topo do celular), favicon e ícones do app. A paleta foi refeita a partir dela: azul-noite e
  acento índigo, com o degradê ciano→violeta só nas iniciais.
- **Imagens dos objetivos:** antes davam "501 Not Implemented". Agora ficam no D1 (tabela `images`, migração 0006),
  com tipo conferido pela assinatura do arquivo e limite de 1,9 MB; o navegador reduz para JPEG de até 1600 px antes
  de enviar (aceita também HEIC do iPhone). `GET /api/images/:id` só para o dono.
- **Notificações push (Web Push):** criptografia RFC 8291 e VAPID RFC 8292 com WebCrypto, sem bibliotecas.
  Lembrete antes do compromisso contando o deslocamento, resumo do dia no horário escolhido, teste e lista de
  aparelhos em Configurações. O cron passou a rodar a cada 5 minutos. Só aceita serviços de push conhecidos (Apple,
  Google, Mozilla, Microsoft). Inscrição recusada pelo serviço (404/410) é apagada.
- **App instalável:** manifesto, ícones e service worker (só push, sem cache). No iPhone, push exige o app na Tela de
  Início (iOS 16.4+); a tela explica o passo a passo.
- Corrigido o erro NG0950 na tela de Saúde (input lido antes de existir).

**Testes:** 89 testes do Worker (4 novos: push cifrado e decifrado com a chave do aparelho, assinatura VAPID
conferida, lembrete único pelo cron, resumo diário, inscrição morta, imagens) e 31 do frontend. No navegador
integrado: logo, envio de imagem de 5 MB reduzida e salva, tela de notificações. O service worker não registra no
navegador integrado do app (limitação dele); falta testar num iPhone real.

## Fase 7: funcionar sozinho por anos ✅ (2026-12-12)

Análise de longevidade em `docs/MANUTENCAO.md`. O que mudou:

- **IA à prova de modelo descontinuado:** se a Groq desligar o modelo em uso, o servidor consulta os modelos ativos,
  escolhe outro (lista de preferência, depois o de chat com mais contexto) e repete a pergunta sem o usuário perceber.
  De hora em hora confere e volta ao modelo configurado quando ele reaparece. O dono é avisado.
- **Saúde do sistema:** cada rotina do cron registra a última execução (`job_runs`); três falhas seguidas avisam o
  dono por push e Telegram. Espaço do banco conferido de hora em hora, com aviso aos 80%. Tela nova em Configurações.
- **Backup semanal no Telegram:** opcional; todo domingo, no horário do resumo, chega um JSON com todos os dados.
  Botão "Enviar backup agora".
- **Fechamento do dia (push):** à noite, no horário escolhido, lembra os hábitos que faltam, convida a escrever no
  diário e, aos domingos, a revisar a semana. Sem nada pendente, não manda nada.
- **Atalhos do app** (Android): Nova tarefa, Foco, Diário, Assistente.
- Cron em dois gatilhos: a cada 5 min (lembretes, resumos, backup) e de hora em hora (verificações, limpeza às 03h UTC).
- Corrigido um ciclo de importação que deixaria o limite de tamanho das fotos do Telegram sem valor.

**Testes:** 94 testes do Worker (5 novos: troca automática de modelo e volta, escolha de modelo, saúde do sistema,
fechamento do dia, backup no Telegram) e 31 do frontend. Tela de saúde do sistema conferida no navegador.


## Lançamentos e widget do iPhone (2026-12-16)

- Parcelamento (2 a 60), duplicar, excluir parcela e seguintes, ações em lote, busca e exportação CSV.
- Widget para o app Scriptable (`frontend/public/widget/assistente-cg.js`), instalado em Configurações.
- API `/api/quick/*` autenticada por chave própria (`X-Atalho-Key`, só o hash no banco). Migration V8.
- Nos dois backends: Spring Boot (migration V8) e Worker (`0008`). Publicação do Worker: `cd worker && npm run deploy`.
