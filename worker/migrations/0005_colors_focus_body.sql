-- Cor e tempo de deslocamento nos compromissos, sessões de foco (pomodoro) e acompanhamento físico.

-- Cor escolhida para o compromisso (chave da paleta do app; NULL usa a cor da área).
ALTER TABLE events ADD COLUMN color TEXT;
-- Minutos de deslocamento antes (ida) e depois (volta) do compromisso.
ALTER TABLE events ADD COLUMN travel_before INTEGER NOT NULL DEFAULT 0 CHECK (travel_before BETWEEN 0 AND 600);
ALTER TABLE events ADD COLUMN travel_after INTEGER NOT NULL DEFAULT 0 CHECK (travel_after BETWEEN 0 AND 600);

-- Um ciclo de foco concluído (pomodoro). Pausas não são registradas.
CREATE TABLE focus_sessions (
    id         TEXT PRIMARY KEY,
    user_id    TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    day        TEXT    NOT NULL,
    minutes    INTEGER NOT NULL CHECK (minutes BETWEEN 1 AND 180),
    label      TEXT,
    task_id    TEXT    REFERENCES tasks (id) ON DELETE SET NULL,
    subject_id TEXT    REFERENCES study_subjects (id) ON DELETE SET NULL,
    created_at TEXT    NOT NULL
);
CREATE INDEX ix_focus_user_day ON focus_sessions (user_id, day);

-- Medidas corporais, uma por dia. Valores em centésimos (kg, % e cm).
CREATE TABLE body_measurements (
    id         TEXT PRIMARY KEY,
    user_id    TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    day        TEXT    NOT NULL,
    weight     INTEGER CHECK (weight BETWEEN 2000 AND 40000),
    body_fat   INTEGER CHECK (body_fat BETWEEN 100 AND 7000),
    waist      INTEGER CHECK (waist BETWEEN 3000 AND 25000),
    hip        INTEGER CHECK (hip BETWEEN 3000 AND 25000),
    chest      INTEGER CHECK (chest BETWEEN 3000 AND 25000),
    arm        INTEGER CHECK (arm BETWEEN 1000 AND 10000),
    thigh      INTEGER CHECK (thigh BETWEEN 2000 AND 15000),
    notes      TEXT,
    created_at TEXT    NOT NULL,
    updated_at TEXT    NOT NULL,
    UNIQUE (user_id, day)
);
