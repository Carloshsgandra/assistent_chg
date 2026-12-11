-- Assistente CG no D1 (SQLite). Fase 1: usuários, sessões e finanças.
-- Datas: TEXT 'AAAA-MM-DD'. Instantes: TEXT ISO-8601 em UTC. Dinheiro: INTEGER em centavos.
-- Booleanos: INTEGER 0/1. Ids: UUID em TEXT. O D1 aplica as chaves estrangeiras (ON DELETE).

CREATE TABLE users (
    id            TEXT PRIMARY KEY,
    email         TEXT    NOT NULL,
    password_hash TEXT    NOT NULL,
    name          TEXT    NOT NULL,
    timezone      TEXT    NOT NULL DEFAULT 'America/Sao_Paulo',
    created_at    TEXT    NOT NULL,
    updated_at    TEXT    NOT NULL
);
CREATE UNIQUE INDEX ux_users_email ON users (lower(email));

CREATE TABLE refresh_tokens (
    id          TEXT PRIMARY KEY,
    user_id     TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    token_hash  TEXT NOT NULL,
    family_id   TEXT NOT NULL,
    expires_at  TEXT NOT NULL,
    revoked_at  TEXT,
    created_at  TEXT NOT NULL,
    user_agent  TEXT
);
CREATE UNIQUE INDEX ux_refresh_tokens_hash ON refresh_tokens (token_hash);
CREATE INDEX ix_refresh_tokens_user ON refresh_tokens (user_id);
CREATE INDEX ix_refresh_tokens_family ON refresh_tokens (family_id);

-- Tentativas de login falhas (por e-mail e por IP), para o bloqueio temporário.
CREATE TABLE login_failures (
    key TEXT NOT NULL,
    at  TEXT NOT NULL
);
CREATE INDEX ix_login_failures ON login_failures (key, at);

-- Metas (Vision Board). As rotas chegam na fase 2; a tabela fica aqui porque as caixinhas apontam para ela.
CREATE TABLE goals (
    id             TEXT PRIMARY KEY,
    user_id        TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    title          TEXT    NOT NULL,
    description    TEXT,
    motivation     TEXT,
    category       TEXT    NOT NULL,
    target_year    INTEGER NOT NULL,
    target_quarter INTEGER CHECK (target_quarter BETWEEN 1 AND 4),
    deadline       TEXT,
    metric_unit    TEXT,
    -- Métricas em centésimos (até 2 casas decimais).
    metric_start   INTEGER,
    metric_current INTEGER,
    metric_target  INTEGER,
    status         TEXT    NOT NULL DEFAULT 'ACTIVE',
    image_id       TEXT,
    created_at     TEXT    NOT NULL,
    updated_at     TEXT    NOT NULL
);
CREATE INDEX ix_goals_user ON goals (user_id);

CREATE TABLE fin_categories (
    id         TEXT PRIMARY KEY,
    user_id    TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name       TEXT    NOT NULL,
    kind       TEXT    NOT NULL CHECK (kind IN ('INCOME', 'EXPENSE')),
    archived   INTEGER NOT NULL DEFAULT 0,
    created_at TEXT    NOT NULL,
    updated_at TEXT    NOT NULL
);
CREATE UNIQUE INDEX ux_fin_categories_name ON fin_categories (user_id, kind, lower(name));

CREATE TABLE fin_debts (
    id                     TEXT PRIMARY KEY,
    user_id                TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    creditor               TEXT    NOT NULL,
    description            TEXT,
    original_cents         INTEGER NOT NULL CHECK (original_cents > 0),
    balance_cents          INTEGER NOT NULL CHECK (balance_cents >= 0),
    -- Taxa mensal em milésimos de ponto percentual (2,5% = 2500).
    monthly_rate_milli     INTEGER CHECK (monthly_rate_milli >= 0 AND monthly_rate_milli <= 100000),
    minimum_payment_cents  INTEGER CHECK (minimum_payment_cents > 0),
    due_day                INTEGER CHECK (due_day BETWEEN 1 AND 31),
    created_at             TEXT    NOT NULL,
    updated_at             TEXT    NOT NULL
);
CREATE INDEX ix_fin_debts_user ON fin_debts (user_id);

CREATE TABLE fin_transactions (
    id           TEXT PRIMARY KEY,
    user_id      TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    kind         TEXT    NOT NULL CHECK (kind IN ('INCOME', 'EXPENSE')),
    description  TEXT    NOT NULL,
    amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
    due_date     TEXT    NOT NULL,
    paid_cents   INTEGER CHECK (paid_cents > 0),
    paid_date    TEXT,
    category_id  TEXT    REFERENCES fin_categories (id) ON DELETE SET NULL,
    fixed        INTEGER NOT NULL DEFAULT 0,
    debt_id      TEXT    REFERENCES fin_debts (id) ON DELETE SET NULL,
    source_id    TEXT,
    notes        TEXT,
    created_at   TEXT    NOT NULL,
    updated_at   TEXT    NOT NULL,
    CHECK ((paid_cents IS NULL) = (paid_date IS NULL))
);
CREATE INDEX ix_fin_transactions_user_due ON fin_transactions (user_id, due_date);
CREATE UNIQUE INDEX ux_fin_transactions_copy ON fin_transactions (user_id, source_id, due_date) WHERE source_id IS NOT NULL;

CREATE TABLE fin_budgets (
    user_id      TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    category_id  TEXT    NOT NULL REFERENCES fin_categories (id) ON DELETE CASCADE,
    month        TEXT    NOT NULL,
    limit_cents  INTEGER NOT NULL CHECK (limit_cents > 0),
    PRIMARY KEY (category_id, month)
);
CREATE INDEX ix_fin_budgets_user ON fin_budgets (user_id, month);

CREATE TABLE fin_savings (
    id            TEXT PRIMARY KEY,
    user_id       TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name          TEXT    NOT NULL,
    kind          TEXT    NOT NULL CHECK (kind IN ('EMERGENCY', 'GOAL', 'PURCHASE')),
    target_cents  INTEGER CHECK (target_cents > 0),
    target_date   TEXT,
    goal_id       TEXT    REFERENCES goals (id) ON DELETE SET NULL,
    archived      INTEGER NOT NULL DEFAULT 0,
    notes         TEXT,
    created_at    TEXT    NOT NULL,
    updated_at    TEXT    NOT NULL
);
CREATE INDEX ix_fin_savings_user ON fin_savings (user_id);

CREATE TABLE fin_savings_moves (
    id           TEXT PRIMARY KEY,
    savings_id   TEXT    NOT NULL REFERENCES fin_savings (id) ON DELETE CASCADE,
    day          TEXT    NOT NULL,
    amount_cents INTEGER NOT NULL CHECK (amount_cents <> 0),
    note         TEXT,
    created_at   TEXT    NOT NULL
);
CREATE INDEX ix_fin_savings_moves ON fin_savings_moves (savings_id, day);
