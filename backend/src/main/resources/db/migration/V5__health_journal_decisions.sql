-- Fase 3: saúde/treino, diário pessoal e registro de decisões.

CREATE TABLE health_settings (
    user_id               UUID PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    weekly_workout_target INTEGER      CHECK (weekly_workout_target BETWEEN 1 AND 14),
    sleep_target_hours    NUMERIC(4, 2) CHECK (sleep_target_hours BETWEEN 3 AND 14),
    updated_at            TIMESTAMPTZ  NOT NULL
);

CREATE TABLE health_workouts (
    id         UUID PRIMARY KEY,
    user_id    UUID         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    day        DATE         NOT NULL,
    kind       VARCHAR(10)  NOT NULL CHECK (kind IN ('STRENGTH', 'CARDIO', 'MOBILITY', 'SPORT', 'WALK', 'OTHER')),
    minutes    INTEGER      NOT NULL CHECK (minutes BETWEEN 1 AND 600),
    intensity  INTEGER      CHECK (intensity BETWEEN 1 AND 3),
    notes      VARCHAR(1000),
    created_at TIMESTAMPTZ  NOT NULL,
    updated_at TIMESTAMPTZ  NOT NULL,
    version    BIGINT       NOT NULL DEFAULT 0
);
CREATE INDEX ix_health_workouts_user ON health_workouts (user_id, day);

-- Uma noite por dia: a data é a do dia em que a pessoa acordou.
CREATE TABLE health_sleep (
    id         UUID PRIMARY KEY,
    user_id    UUID          NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    day        DATE          NOT NULL,
    hours      NUMERIC(4, 2) NOT NULL CHECK (hours > 0 AND hours <= 24),
    quality    INTEGER       CHECK (quality BETWEEN 1 AND 5),
    notes      VARCHAR(1000),
    created_at TIMESTAMPTZ   NOT NULL,
    updated_at TIMESTAMPTZ   NOT NULL,
    version    BIGINT        NOT NULL DEFAULT 0,
    UNIQUE (user_id, day)
);

CREATE TABLE journal_entries (
    id         UUID PRIMARY KEY,
    user_id    UUID         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    day        DATE         NOT NULL,
    kind       VARCHAR(10)  NOT NULL CHECK (kind IN ('DAILY', 'REFLECTION', 'GRATITUDE', 'LEARNING', 'PROBLEM', 'IDEA')),
    title      VARCHAR(160),
    content    TEXT         NOT NULL,
    mood       INTEGER      CHECK (mood BETWEEN 1 AND 5),
    energy     INTEGER      CHECK (energy BETWEEN 1 AND 5),
    created_at TIMESTAMPTZ  NOT NULL,
    updated_at TIMESTAMPTZ  NOT NULL,
    version    BIGINT       NOT NULL DEFAULT 0
);
CREATE INDEX ix_journal_entries_user ON journal_entries (user_id, day);

-- outcome = o que aconteceu (fatos); lessons = o que se conclui (interpretação).
CREATE TABLE decisions (
    id            UUID PRIMARY KEY,
    user_id       UUID         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    title         VARCHAR(160) NOT NULL,
    context       TEXT,
    problem       TEXT,
    alternatives  TEXT,
    decision      TEXT,
    justification TEXT,
    status        VARCHAR(8)   NOT NULL CHECK (status IN ('OPEN', 'DECIDED', 'REVIEWED')),
    decided_on    DATE,
    review_date   DATE,
    outcome       TEXT,
    lessons       TEXT,
    goal_id       UUID         REFERENCES goals (id) ON DELETE SET NULL,
    created_at    TIMESTAMPTZ  NOT NULL,
    updated_at    TIMESTAMPTZ  NOT NULL,
    version       BIGINT       NOT NULL DEFAULT 0
);
CREATE INDEX ix_decisions_user ON decisions (user_id, status);
