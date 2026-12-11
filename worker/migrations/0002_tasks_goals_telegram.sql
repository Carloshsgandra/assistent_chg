-- Fase 2: etapas de metas, tarefas, prioridades do dia e Telegram (webhook).

CREATE TABLE goal_milestones (
    id         TEXT PRIMARY KEY,
    goal_id    TEXT    NOT NULL REFERENCES goals (id) ON DELETE CASCADE,
    title      TEXT    NOT NULL,
    due_date   TEXT,
    done_at    TEXT,
    position   INTEGER NOT NULL,
    created_at TEXT    NOT NULL
);
CREATE INDEX ix_goal_milestones_goal ON goal_milestones (goal_id, position);

CREATE TABLE tasks (
    id                 TEXT PRIMARY KEY,
    user_id            TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    title              TEXT    NOT NULL,
    notes              TEXT,
    status             TEXT    NOT NULL DEFAULT 'OPEN',
    important          INTEGER NOT NULL DEFAULT 0,
    urgent             INTEGER NOT NULL DEFAULT 0,
    area               TEXT,
    due_date           TEXT,
    planned_date       TEXT,
    estimate_minutes   INTEGER CHECK (estimate_minutes BETWEEN 1 AND 1440),
    recurrence         TEXT    NOT NULL DEFAULT 'NONE',
    recurrence_spawned INTEGER NOT NULL DEFAULT 0,
    goal_id            TEXT    REFERENCES goals (id) ON DELETE SET NULL,
    completed_at       TEXT,
    created_at         TEXT    NOT NULL,
    updated_at         TEXT    NOT NULL
);
CREATE INDEX ix_tasks_user_status ON tasks (user_id, status);
CREATE INDEX ix_tasks_goal ON tasks (goal_id);

-- No máximo três prioridades por dia (rank 1..3), cada tarefa uma vez.
CREATE TABLE daily_priorities (
    user_id  TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    day      TEXT    NOT NULL,
    rank     INTEGER NOT NULL CHECK (rank BETWEEN 1 AND 3),
    task_id  TEXT    NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, day, rank),
    UNIQUE (user_id, day, task_id)
);

CREATE TABLE telegram_links (
    id              TEXT PRIMARY KEY,
    user_id         TEXT    NOT NULL UNIQUE REFERENCES users (id) ON DELETE CASCADE,
    chat_id         INTEGER NOT NULL UNIQUE,
    username        TEXT,
    -- Conversa com o assistente (fase 3).
    conversation_id TEXT,
    notify_daily    INTEGER NOT NULL DEFAULT 1,
    daily_hour      INTEGER NOT NULL DEFAULT 7 CHECK (daily_hour BETWEEN 0 AND 23),
    last_digest_on  TEXT,
    created_at      TEXT    NOT NULL,
    updated_at      TEXT    NOT NULL
);

-- Código de uso único, guardado só como hash SHA-256; expira em poucos minutos.
CREATE TABLE telegram_pairing_codes (
    id         TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    code_hash  TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE INDEX ix_telegram_pairing_user ON telegram_pairing_codes (user_id);

-- Tentativas de pareamento erradas por chat (bloqueio de 1 hora após 5).
CREATE TABLE telegram_pairing_failures (
    chat_id INTEGER NOT NULL,
    at      TEXT    NOT NULL
);
CREATE INDEX ix_telegram_pairing_failures ON telegram_pairing_failures (chat_id, at);

-- Updates já processados: o Telegram reenvia o webhook se a resposta demorar.
CREATE TABLE telegram_updates (
    update_id   INTEGER PRIMARY KEY,
    received_at TEXT NOT NULL
);
