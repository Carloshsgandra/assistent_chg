-- Fase 2: organização pessoal (metas, imagens, tarefas, prioridades do dia, agenda, hábitos)
-- Convenções: tudo pertence a um usuário (ON DELETE CASCADE); datas e horários de agenda são "de parede"
-- no fuso do perfil do usuário; instantes técnicos (created_at etc.) em TIMESTAMPTZ.

CREATE TABLE images (
    id           UUID PRIMARY KEY,
    user_id      UUID         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    content_type VARCHAR(32)  NOT NULL,
    size_bytes   INTEGER      NOT NULL CHECK (size_bytes > 0),
    data         BYTEA        NOT NULL,
    created_at   TIMESTAMPTZ  NOT NULL
);
CREATE INDEX ix_images_user ON images (user_id);

CREATE TABLE goals (
    id             UUID PRIMARY KEY,
    user_id        UUID          NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    title          VARCHAR(160)  NOT NULL,
    description    TEXT,
    motivation     TEXT,
    category       VARCHAR(24)   NOT NULL,
    target_year    INTEGER       NOT NULL,
    target_quarter INTEGER       CHECK (target_quarter BETWEEN 1 AND 4),
    deadline       DATE,
    metric_unit    VARCHAR(40),
    metric_start   NUMERIC(14, 2),
    metric_current NUMERIC(14, 2),
    metric_target  NUMERIC(14, 2),
    status         VARCHAR(16)   NOT NULL,
    image_id       UUID          REFERENCES images (id) ON DELETE SET NULL,
    created_at     TIMESTAMPTZ   NOT NULL,
    updated_at     TIMESTAMPTZ   NOT NULL,
    version        BIGINT        NOT NULL DEFAULT 0
);
CREATE INDEX ix_goals_user ON goals (user_id, target_year);

CREATE TABLE goal_milestones (
    id         UUID PRIMARY KEY,
    goal_id    UUID          NOT NULL REFERENCES goals (id) ON DELETE CASCADE,
    title      VARCHAR(200)  NOT NULL,
    due_date   DATE,
    done_at    TIMESTAMPTZ,
    position   INTEGER       NOT NULL,
    created_at TIMESTAMPTZ   NOT NULL
);
CREATE INDEX ix_goal_milestones_goal ON goal_milestones (goal_id, position);

CREATE TABLE tasks (
    id                 UUID PRIMARY KEY,
    user_id            UUID          NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    title              VARCHAR(200)  NOT NULL,
    notes              TEXT,
    status             VARCHAR(16)   NOT NULL,
    important          BOOLEAN       NOT NULL DEFAULT FALSE,
    urgent             BOOLEAN       NOT NULL DEFAULT FALSE,
    area               VARCHAR(24),
    due_date           DATE,
    planned_date       DATE,
    estimate_minutes   INTEGER       CHECK (estimate_minutes BETWEEN 1 AND 1440),
    recurrence         VARCHAR(16)   NOT NULL DEFAULT 'NONE',
    recurrence_spawned BOOLEAN       NOT NULL DEFAULT FALSE,
    goal_id            UUID          REFERENCES goals (id) ON DELETE SET NULL,
    completed_at       TIMESTAMPTZ,
    created_at         TIMESTAMPTZ   NOT NULL,
    updated_at         TIMESTAMPTZ   NOT NULL,
    version            BIGINT        NOT NULL DEFAULT 0
);
CREATE INDEX ix_tasks_user_status ON tasks (user_id, status);
CREATE INDEX ix_tasks_user_due ON tasks (user_id, due_date);
CREATE INDEX ix_tasks_user_planned ON tasks (user_id, planned_date);
CREATE INDEX ix_tasks_goal ON tasks (goal_id);

-- No máximo três prioridades por dia (rank 1..3), cada tarefa uma vez.
CREATE TABLE daily_priorities (
    user_id  UUID     NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    day      DATE     NOT NULL,
    rank     SMALLINT NOT NULL CHECK (rank BETWEEN 1 AND 3),
    task_id  UUID     NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, day, rank),
    UNIQUE (user_id, day, task_id)
);

CREATE TABLE events (
    id           UUID PRIMARY KEY,
    user_id      UUID          NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    title        VARCHAR(160)  NOT NULL,
    notes        TEXT,
    location     VARCHAR(200),
    category     VARCHAR(24)   NOT NULL,
    kind         VARCHAR(16)   NOT NULL,
    start_date   DATE          NOT NULL,
    start_time   TIME,
    end_time     TIME,
    repeat_days  INTEGER       NOT NULL DEFAULT 0 CHECK (repeat_days BETWEEN 0 AND 127),
    repeat_until DATE,
    task_id      UUID          REFERENCES tasks (id) ON DELETE SET NULL,
    created_at   TIMESTAMPTZ   NOT NULL,
    updated_at   TIMESTAMPTZ   NOT NULL,
    version      BIGINT        NOT NULL DEFAULT 0,
    CHECK ((start_time IS NULL AND end_time IS NULL) OR (start_time IS NOT NULL AND end_time IS NOT NULL AND end_time > start_time)),
    CHECK (repeat_until IS NULL OR repeat_until >= start_date)
);
CREATE INDEX ix_events_user_start ON events (user_id, start_date);

-- Ocorrências canceladas de eventos recorrentes ("não haverá aula nesta quinta").
CREATE TABLE event_exceptions (
    event_id UUID NOT NULL REFERENCES events (id) ON DELETE CASCADE,
    day      DATE NOT NULL,
    PRIMARY KEY (event_id, day)
);

CREATE TABLE habits (
    id          UUID PRIMARY KEY,
    user_id     UUID          NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name        VARCHAR(120)  NOT NULL,
    description TEXT,
    days_mask   INTEGER       NOT NULL CHECK (days_mask BETWEEN 1 AND 127),
    archived    BOOLEAN       NOT NULL DEFAULT FALSE,
    created_at  TIMESTAMPTZ   NOT NULL,
    updated_at  TIMESTAMPTZ   NOT NULL,
    version     BIGINT        NOT NULL DEFAULT 0
);
CREATE INDEX ix_habits_user ON habits (user_id);

CREATE TABLE habit_checks (
    habit_id   UUID        NOT NULL REFERENCES habits (id) ON DELETE CASCADE,
    day        DATE        NOT NULL,
    created_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (habit_id, day)
);
