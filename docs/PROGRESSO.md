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

## Fase 2 — Organização pessoal (próxima)

Ordem sugerida, cada item funcional antes do seguinte:

1. Tarefas (CRUD, prioridade importância × urgência, prazos, recorrência) — base de quase tudo.
2. Rotina e compromissos fixos/flexíveis + calendário (dia/semana/mês) + blocos de tempo.
3. Hábitos.
4. Metas com etapas e vínculo a tarefas reais.
5. Vision Board 2027 (imagens, categorias, metas mensuráveis, plano de execução obrigatório).
6. Painel com dados reais: três prioridades, agenda, atrasos, progresso.
