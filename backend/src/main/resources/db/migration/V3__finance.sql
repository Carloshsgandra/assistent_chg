-- Fase 3: finanças pessoais.
-- Valores em NUMERIC(14,2) (reais). Um lançamento tem o valor PREVISTO (amount) e, quando pago, o valor e a data
-- EFETIVOS (paid_amount, paid_date) — o sistema diferencia registrado, previsto e pago.
-- Nenhum dado bancário sensível (senhas, números de conta/cartão) é armazenado.

CREATE TABLE fin_categories (
    id         UUID PRIMARY KEY,
    user_id    UUID         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name       VARCHAR(60)  NOT NULL,
    kind       VARCHAR(8)   NOT NULL CHECK (kind IN ('INCOME', 'EXPENSE')),
    archived   BOOLEAN      NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ  NOT NULL,
    updated_at TIMESTAMPTZ  NOT NULL,
    version    BIGINT       NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX ux_fin_categories_name ON fin_categories (user_id, kind, lower(name));

CREATE TABLE fin_debts (
    id                    UUID PRIMARY KEY,
    user_id               UUID           NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    creditor              VARCHAR(120)   NOT NULL,
    description           TEXT,
    original_amount       NUMERIC(14, 2) NOT NULL CHECK (original_amount > 0),
    balance               NUMERIC(14, 2) NOT NULL CHECK (balance >= 0),
    monthly_interest_rate NUMERIC(6, 3)  CHECK (monthly_interest_rate >= 0 AND monthly_interest_rate <= 100),
    minimum_payment       NUMERIC(14, 2) CHECK (minimum_payment > 0),
    due_day               INTEGER        CHECK (due_day BETWEEN 1 AND 31),
    created_at            TIMESTAMPTZ    NOT NULL,
    updated_at            TIMESTAMPTZ    NOT NULL,
    version               BIGINT         NOT NULL DEFAULT 0
);
CREATE INDEX ix_fin_debts_user ON fin_debts (user_id);

CREATE TABLE fin_transactions (
    id          UUID PRIMARY KEY,
    user_id     UUID           NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    kind        VARCHAR(8)     NOT NULL CHECK (kind IN ('INCOME', 'EXPENSE')),
    description VARCHAR(160)   NOT NULL,
    amount      NUMERIC(14, 2) NOT NULL CHECK (amount > 0),
    due_date    DATE           NOT NULL,
    paid_amount NUMERIC(14, 2) CHECK (paid_amount > 0),
    paid_date   DATE,
    category_id UUID           REFERENCES fin_categories (id) ON DELETE SET NULL,
    fixed       BOOLEAN        NOT NULL DEFAULT FALSE,
    debt_id     UUID           REFERENCES fin_debts (id) ON DELETE SET NULL,
    source_id   UUID,
    notes       TEXT,
    created_at  TIMESTAMPTZ    NOT NULL,
    updated_at  TIMESTAMPTZ    NOT NULL,
    version     BIGINT         NOT NULL DEFAULT 0,
    CHECK ((paid_amount IS NULL) = (paid_date IS NULL))
);
CREATE INDEX ix_fin_transactions_user_due ON fin_transactions (user_id, due_date);
CREATE UNIQUE INDEX ux_fin_transactions_copy ON fin_transactions (user_id, source_id, due_date) WHERE source_id IS NOT NULL;

CREATE TABLE fin_budgets (
    user_id      UUID           NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    category_id  UUID           NOT NULL REFERENCES fin_categories (id) ON DELETE CASCADE,
    month        DATE           NOT NULL CHECK (EXTRACT(DAY FROM month) = 1),
    limit_amount NUMERIC(14, 2) NOT NULL CHECK (limit_amount > 0),
    PRIMARY KEY (category_id, month)
);
CREATE INDEX ix_fin_budgets_user ON fin_budgets (user_id, month);

CREATE TABLE fin_savings (
    id            UUID PRIMARY KEY,
    user_id       UUID           NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name          VARCHAR(80)    NOT NULL,
    kind          VARCHAR(12)    NOT NULL CHECK (kind IN ('EMERGENCY', 'GOAL', 'PURCHASE')),
    target_amount NUMERIC(14, 2) CHECK (target_amount > 0),
    target_date   DATE,
    goal_id       UUID           REFERENCES goals (id) ON DELETE SET NULL,
    archived      BOOLEAN        NOT NULL DEFAULT FALSE,
    notes         TEXT,
    created_at    TIMESTAMPTZ    NOT NULL,
    updated_at    TIMESTAMPTZ    NOT NULL,
    version       BIGINT         NOT NULL DEFAULT 0
);
CREATE INDEX ix_fin_savings_user ON fin_savings (user_id);

CREATE TABLE fin_savings_moves (
    id         UUID PRIMARY KEY,
    savings_id UUID           NOT NULL REFERENCES fin_savings (id) ON DELETE CASCADE,
    day        DATE           NOT NULL,
    amount     NUMERIC(14, 2) NOT NULL CHECK (amount <> 0),
    note       VARCHAR(200),
    created_at TIMESTAMPTZ    NOT NULL
);
CREATE INDEX ix_fin_savings_moves ON fin_savings_moves (savings_id, day);
