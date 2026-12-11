# Assistente CG no Cloudflare Workers

Esta é a versão do backend para o plano gratuito da Cloudflare. Ela foi reescrita em TypeScript a partir da
API Java e mantém as mesmas rotas, os mesmos JSON e os mesmos códigos de erro, então o frontend Angular funciona
sem nenhuma mudança.

- **API:** um Worker com Hono que atende só `/api/*`.
- **Telas:** o build do Angular, servido como assets estáticos do Worker, com fallback de SPA e CSP no
  arquivo `_headers`.
- **Banco:** D1 (SQLite). O dinheiro é guardado em centavos inteiros e as datas como texto `AAAA-MM-DD`.
- **Tarefas agendadas:** Cron Trigger diário que limpa sessões vencidas e tentativas de login antigas.

## O que já foi migrado (fase 1)

| Módulo | Situação |
|---|---|
| Login, cadastro, sessões, troca de senha, perfil, exclusão de conta | ✅ |
| Finanças: categorias, lançamentos, fixos, limites, dívidas, caixinhas, resumo, importação CSV | ✅ |
| Exportação de dados | ✅ perfil e finanças |
| Painel, tarefas, agenda, hábitos, metas, estudos, carreira, saúde, diário, decisões, relatórios, revisão | ❌ fase 2 em diante |
| Assistente com IA e Telegram | ❌ fase 2 em diante (o Telegram depende de tarefas, painel e assistente) |

Enquanto um módulo não foi migrado, a tela dele mostra "Recurso não encontrado". As telas de finanças e de
conta funcionam por completo.

## Diferenças em relação à versão Java

- **Senhas:** o hash é PBKDF2-SHA256 com 100.000 iterações, o máximo que o Workers aceita. A versão Java usa
  bcrypt, então as contas não são migradas: é preciso criar a conta de novo.
- **Limite de login:** as tentativas falhas ficam no D1, e não em memória, para valer em todas as instâncias.
- **Metas:** por enquanto existe só a tabela, para as caixinhas poderem se ligar a uma meta. As rotas
  `/api/goals` chegam na fase 2. Até lá, uma caixinha com `goalId` é recusada com `GOAL_NOT_FOUND`.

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

Os testes de API sobem um `wrangler dev` próprio, na porta 8799, com um banco D1 vazio e temporário. Eles cobrem:

- Login, rotação de sessão e detecção de reuso de token.
- Bloqueio por tentativas de login.
- Isolamento entre contas e exclusão em cascata.
- Todas as rotas de finanças, incluindo o resumo e a importação de CSV.
- Testes de unidade de dinheiro, datas, CSV, simulação de dívida e hash de senha.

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
7. Depois de criar a conta, troque `REGISTRATION_ENABLED` para `"false"` no `wrangler.jsonc` e rode
   `npm run deploy` de novo.

Limites do plano gratuito que importam aqui:

- 100 mil requisições por dia.
- 10 ms de CPU por requisição. O login é o ponto mais pesado, por causa do PBKDF2.
- D1 com 5 GB.

Não foi medido em produção se o login fica dentro dos 10 ms. Se o painel da Cloudflare mostrar "exceeded CPU" no
login, a saída é o plano pago, a partir de US$ 5/mês.
