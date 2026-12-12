# Manutenção: o que roda sozinho e o que pode pedir você

O Assistente CG foi pensado para funcionar por anos sem cuidados recorrentes. Este documento lista os riscos
de longo prazo, o que o próprio sistema faz a respeito e o que, raramente, pode exigir uma ação sua.

## O que não envelhece

- **Código no servidor:** o Worker roda com `compatibility_date` fixa. A Cloudflare mantém esse comportamento
  indefinidamente, então nada quebra por atualização da plataforma. Não há servidor, sistema operacional ou
  pacote para atualizar em produção.
- **Telas:** arquivos estáticos já compilados. O service worker só recebe notificações (não guarda páginas em
  cache), então cada publicação chega na hora a todos os aparelhos.
- **Banco:** D1 (SQLite). Migrações só acrescentam tabelas e colunas.

## Riscos de longo prazo e o que o sistema faz sozinho

| Risco | Quando aconteceria | O que acontece sozinho |
| --- | --- | --- |
| Modelo de IA desligado pela Groq | Já aconteceu em 2026 (Llama 3.3 e Llama 4 Scout) | No primeiro erro, o servidor consulta os modelos ativos, escolhe outro e repete a pergunta. De hora em hora confere de novo e volta ao modelo configurado quando ele reaparece. O dono recebe aviso. |
| Rotina do cron falhando (resumo, push, backup, limpeza) | Serviço externo fora do ar, mudança de API | Cada execução fica registrada. Depois de 3 falhas seguidas, o dono recebe aviso no celular e no Telegram. |
| Banco cheio (500 MB no plano gratuito) | Muitas imagens ou anos de conversas | Conferido de hora em hora. Com 80% de uso, o dono recebe aviso (no máximo um por semana). |
| Perda de dados | Erro humano, conta comprometida | O D1 guarda o histórico recente (Time Travel). Com o backup semanal ligado, todo domingo chega no Telegram um arquivo JSON com todos os dados. |
| Aparelho trocado ou notificação revogada | Troca de celular | Inscrições que o serviço de push diz não existirem mais são apagadas sozinhas. |
| Dados temporários acumulando | Sempre | Limpeza diária às 03:00 UTC: sessões vencidas, tentativas de login, mensagens do Telegram já processadas, registro de notificações enviadas. |

O "dono" é a primeira conta criada. Os avisos vão para os aparelhos dela com notificações ativadas e para o
Telegram dela, se vinculado.

## Onde ver

Configurações › **Saúde do sistema** mostra o modelo de IA em uso (e se foi trocado sozinho), a última execução
de cada rotina, o espaço usado e um resumo do tipo "Tudo funcionando" ou do que precisa de atenção.

## O que pode, raramente, pedir uma ação sua

1. **A chave da Groq for revogada ou expirar:** o assistente avisa "A chave do provedor de IA foi recusada".
   Gere uma nova em console.groq.com e grave:
   ```bash
   cd worker && npx wrangler secret put GROQ_API_KEY
   ```
2. **O bot do Telegram for apagado:** crie outro no @BotFather e grave `TELEGRAM_BOT_TOKEN` do mesmo jeito.
3. **Nenhum modelo de chat restar na Groq:** o assistente responde que o modelo não está disponível. Defina
   `GROQ_MODEL` (e `GROQ_VISION_MODEL`, para fotos) em `wrangler.jsonc` com um modelo listado em
   console.groq.com/docs/models e publique (`npm run deploy`).
4. **Banco perto do limite:** apague imagens de objetivos e conversas antigas do assistente, ou passe para o
   plano pago do D1.

Nada disso tem data marcada. Fora esses casos, não há tarefa periódica.
