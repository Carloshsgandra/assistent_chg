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
- Deploy/produção (HTTPS, proxy reverso, CSP do frontend) ainda não configurado.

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

## Fase 3 — Desenvolvimento pessoal (próxima)

Finanças, faculdade e estudos, carreira, treino e saúde, diário e decisões.
