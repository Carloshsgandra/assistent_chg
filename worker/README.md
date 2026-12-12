# Assistente CG no Cloudflare Workers

Esta é a versão do backend para o plano gratuito da Cloudflare. Ela foi reescrita em TypeScript a partir da
API Java e mantém as mesmas rotas, os mesmos JSON e os mesmos códigos de erro, então o frontend Angular funciona
sem nenhuma mudança.

- **API:** um Worker com Hono que atende só `/api/*`.
- **Telas:** o build do Angular, servido como assets estáticos do Worker, com fallback de SPA e CSP no
  arquivo `_headers`.
- **Banco:** D1 (SQLite). O dinheiro é guardado em centavos inteiros e as datas como texto `AAAA-MM-DD`.
- **Tarefas agendadas:** Cron Trigger a cada 15 minutos: resumo diário do Telegram e, uma vez por dia, limpeza de
  sessões vencidas, códigos de pareamento e tentativas antigas.

## O que já foi migrado

| Módulo | Situação |
|---|---|
| Login, cadastro, sessões, troca de senha, perfil, exclusão de conta | ✅ fase 1 |
| Finanças: categorias, lançamentos, fixos, limites, dívidas, caixinhas, resumo, importação CSV | ✅ fase 1 |
| Tarefas, recorrência, prioridades do dia | ✅ fase 2 |
| Objetivos (Vision Board) com métrica e etapas | ✅ fase 2, sem imagens |
| Painel do dia com agenda, hábitos e alertas de tarefas, metas, finanças, estudos e decisões | ✅ fase 4 |
| Telegram por webhook: vínculo, /hoje, /tarefas, /nova, /semana, /notificacoes, /sair e resumo diário | ✅ fase 2 |
| Exportação de dados | ✅ todos os módulos migrados |
| Assistente com IA: conversas, ferramentas de leitura, propostas com confirmação, memórias | ✅ fase 3 |
| Assistente no Telegram (texto livre, /novaconversa, botões Confirmar/Recusar) | ✅ fase 3 |
| Agenda (compromissos recorrentes), hábitos, diário, decisões, saúde (treino e sono) | ✅ fase 4 |
| Estudos (disciplinas, sessões com revisão espaçada, provas, materiais) e carreira | ✅ fase 4 |
| Revisão semanal/mensal e relatórios (tendências, finanças, padrões) | ✅ fase 4 |
| Cores e tempo de deslocamento nos compromissos, Pomodoro (foco), acompanhamento físico | ✅ fase 5 |
| IA gratuita pela Groq, imagens no assistente (web e Telegram), respostas formatadas no Telegram | ✅ fase 5 |
| Imagens dos objetivos (no D1, reduzidas no navegador) | ✅ fase 6 |
| App instalável (PWA) e notificações push, inclusive no iPhone | ✅ fase 6 |
| IA que troca de modelo sozinha, saúde do sistema, backup semanal no Telegram, fechamento do dia | ✅ fase 7 (ver `docs/MANUTENCAO.md`) |

## Diferenças em relação à versão Java

- **Senhas:** o hash é PBKDF2-SHA256 com 100.000 iterações, o máximo que o Workers aceita. A versão Java usa
  bcrypt, então as contas não são migradas: é preciso criar a conta de novo.
- **Limite de login:** as tentativas falhas ficam no D1, e não em memória, para valer em todas as instâncias.
- **Imagens dos objetivos:** ainda não existem (precisam de armazenamento de arquivos). Enviar uma imagem responde
  501 `IMAGES_NOT_AVAILABLE`.
- **Telegram:** a versão Java consulta o Telegram o tempo todo (long polling). Aqui o Telegram chama o Worker
  (webhook), protegido por um segredo no cabeçalho `X-Telegram-Bot-Api-Secret-Token`. Updates repetidos são
  ignorados. O resumo diário roda num cron a cada 15 minutos e respeita o horário e o fuso de cada usuário.
- **/semana no Telegram:** mostra tarefas concluídas (com a semana anterior), quanto foi pago e quanto foi
  recebido. Estudos, treinos e hábitos ainda não aparecem nele.
- **Assistente com IA:** dois provedores. Com `GROQ_API_KEY` definida, usa a Groq (plano gratuito, API compatível
  com a da OpenAI), com `openai/gpt-oss-120b` para texto e `qwen/qwen3.8-27b` quando há
  imagem (troque por `GROQ_MODEL` e `GROQ_VISION_MODEL`). Sem ela, usa o SDK oficial da Anthropic com
  `claude-opus-5-5`, esforço `medium` e fallback do servidor (`fallbacks: "default"`). A Groq vence quando as duas
  estão definidas. O limite gratuito da Groq estourado vira um aviso de "tente em instantes", não um erro genérico.
  O modelo lê painel, tarefas, agenda (com deslocamentos), objetivos, finanças, saúde (treino, sono, medidas e foco)
  e memórias; estudos, carreira, diário e decisões ainda não têm ferramenta. Imagens anexadas vão só para o
  provedor: o histórico guarda o texto e a marcação `[imagem enviada]`, nunca a imagem. Ele
  nunca acessa o banco nem escreve SQL. Criar ou planejar tarefas e guardar memórias vira uma proposta, e nada
  acontece sem você confirmar. O limite padrão é de 30 mensagens por hora por conta, guardado no D1.
- **Texto livre e fotos no Telegram:** vão para o assistente quando há um provedor de IA configurado. Fotos (ou
  imagens enviadas como arquivo) com legenda opcional são baixadas pelo Worker, conferidas no tamanho e repassadas
  ao modelo de visão. A resposta é convertida de Markdown para o HTML do Telegram (negrito, itálico, código, listas),
  com reenvio em texto puro se o Telegram recusar a formatação. Áudio, vídeo e figurinhas recebem um aviso.

## Rodar localmente

```bash
cd worker
npm install
npm run build:frontend          # compila o Angular e gera o _headers
printf 'JWT_SECRET=%s\nCOOKIE_SECURE=false\n' "$(openssl rand -base64 48)" > .dev.vars
npm run db:migrate:local
npm run dev                     # http://localhost:8787
```

## Testes

```bash
npm run typecheck
npm test
```

Os testes de API sobem um `wrangler dev` próprio, na porta 8799, com um banco D1 vazio e temporário, uma API do
Telegram falsa na porta 8798 e uma API da Anthropic falsa na porta 8797. Um segundo `wrangler dev`, na porta 8795,
roda configurado com uma API da Groq falsa na porta 8796. Os testes nunca chamam a Anthropic nem a Groq de verdade.
Eles cobrem:

- Login, rotação de sessão e detecção de reuso de token.
- Bloqueio por tentativas de login.
- Isolamento entre contas e exclusão em cascata.
- Todas as rotas de finanças, incluindo o resumo e a importação de CSV.
- Tarefas (visões, recorrência, prioridades), objetivos (progresso, etapas) e o painel com os alertas.
- Telegram: vínculo, segredo do webhook, update repetido, comandos, botões, isolamento entre contas e o cron.
- Assistente: formato do pedido (modelo, esforço, fallback, ferramentas), laço de ferramentas que devolve a resposta
  sem alteração, recusa, corte, limite de rodadas e por hora, erro do provedor, propostas que só valem depois de
  confirmadas e o assistente pelo Telegram.
- Groq: formato do pedido, laço de ferramentas em chat completions, argumento malformado, imagem no modelo de
  visão, limite 429 e foto pelo Telegram com resposta em HTML.
- Cores e deslocamento dos compromissos na carga do dia, ciclos de foco e medidas corporais.
- Testes de unidade de dinheiro, datas, CSV, simulação de dívida, hash de senha e conversão Markdown → HTML do
  Telegram.

## Publicar (conta gratuita da Cloudflare)

1. Crie a conta em https://dash.cloudflare.com/sign-up. Não precisa de cartão.
2. Entre pela linha de comando. O navegador vai abrir.
   ```bash
   npx wrangler login
   ```
3. Crie o banco e copie o `database_id` que aparecer para o `wrangler.jsonc`:
   ```bash
   npx wrangler d1 create assistente-cg
   ```
4. Grave o segredo dos tokens. Gere o valor com `openssl rand -base64 48` e cole quando o comando pedir:
   ```bash
   npx wrangler secret put JWT_SECRET
   ```
5. Publique. O comando compila as telas, aplica as migrações no D1 e envia o Worker:
   ```bash
   npm run deploy
   ```
6. Abra o endereço `https://assistente-cg.<sua-conta>.workers.dev` e crie sua conta.
7. (Opcional) Ligue o Telegram. Crie o bot no @BotFather e grave o token e um segredo de webhook. Gere o segredo
   com `openssl rand -hex 32`. Cole cada valor só no prompt do comando, nunca no chat nem em arquivos:
   ```bash
   npx wrangler secret put TELEGRAM_BOT_TOKEN
   npx wrangler secret put TELEGRAM_WEBHOOK_SECRET
   ```
   Depois registre o webhook, com os mesmos valores nas variáveis do seu terminal:
   ```bash
   TELEGRAM_BOT_TOKEN=... TELEGRAM_WEBHOOK_SECRET=... node scripts/telegram-webhook.mjs https://assistente-cg.<sua-conta>.workers.dev
   ```
   No app, abra Configurações › Telegram, gere o código e envie `/start CÓDIGO` para o bot.
8. (Opcional) Ligue o assistente com IA. Opção gratuita: crie a chave em https://console.groq.com (sem cartão) e
   cole só no prompt do comando. O plano gratuito tem limite de pedidos por minuto e por dia:
   ```bash
   npx wrangler secret put GROQ_API_KEY
   ```
   Opção paga: gere a chave em https://platform.claude.com. Cada mensagem gera custo na sua conta da Anthropic:
   ```bash
   npx wrangler secret put ANTHROPIC_API_KEY
   ```
   Para mudar o modelo, o esforço ou o limite por hora, use as variáveis `ASSISTANT_MODEL`, `ASSISTANT_EFFORT` e
   `ASSISTANT_MAX_MESSAGES_PER_HOUR` no `wrangler.jsonc`.
9. (Opcional) Ligue as notificações push. Gere o par de chaves; a privada vai só para um arquivo:
   ```bash
   node scripts/vapid-keys.mjs /tmp/vapid_private
   ```
   Ponha a chave pública impressa em `vars.VAPID_PUBLIC_KEY` no `wrangler.jsonc` e grave a privada como segredo:
   ```bash
   npx wrangler secret put VAPID_PRIVATE_KEY < /tmp/vapid_private && rm /tmp/vapid_private
   ```
   No iPhone (iOS 16.4+): abra o site no Safari, Compartilhar › Adicionar à Tela de Início, abra pelo ícone e ative
   em Configurações › Notificações no celular.
10. Depois de criar a conta, troque `REGISTRATION_ENABLED` para `"false"` no `wrangler.jsonc` e rode
   `npm run deploy` de novo.

Limites do plano gratuito que importam aqui:

- 100 mil requisições por dia. O cron de 15 em 15 minutos gasta cerca de 100 delas.
- 10 ms de CPU por requisição. O login é o ponto mais pesado, por causa do PBKDF2.
- D1 com 5 GB.

Não foi medido em produção se o login fica dentro dos 10 ms. Se o painel da Cloudflare mostrar "exceeded CPU" no
login, a saída é o plano pago, a partir de US$ 5/mês.
