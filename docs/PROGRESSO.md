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
- Revisão semanal/mensal continua planejada para a Fase 4.

## Fase 4 — Inteligência artificial (próxima)

Assistente contextual com provedor substituível, memória estruturada, ferramentas internas (sem SQL livre),
planejamento, análise de decisões e revisões periódicas.
