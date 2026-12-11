# Assistente CG

Sistema operacional pessoal: uma central de comando para organizar rotina, metas, finanças, estudos e carreira,
com um assistente de IA crítico e objetivo — acessível pelo Web App e, futuramente, pelo Telegram, sobre os mesmos dados.

> **Estado atual: Fase 1 — Fundação concluída.** Autenticação segura, perfil, privacidade (exportar/excluir dados),
> estrutura visual (sidebar, tema claro/escuro, responsivo) e base para os próximos módulos.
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

## API (Fase 1)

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

Erros seguem o padrão RFC 9457 (`application/problem+json`) com um campo `code` estável e, em validações, `errors` por campo.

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
- Logs sem senhas, tokens ou corpos de requisição.
