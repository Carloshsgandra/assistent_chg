-- Fase 4: agenda, hábitos, saúde, diário, decisões, estudos e carreira.
-- Datas em TEXT AAAA-MM-DD, horas em TEXT HH:MM, instantes em ISO. Números com casas decimais em centésimos
-- (horas de sono, pesos e notas) e dinheiro em centavos, sempre INTEGER.

CREATE TABLE events (
    id           TEXT PRIMARY KEY,
    user_id      TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    title        TEXT    NOT NULL,
    notes        TEXT,
    location     TEXT,
    category     TEXT    NOT NULL,
    kind         TEXT    NOT NULL CHECK (kind IN ('FIXED', 'FLEXIBLE', 'TIME_BLOCK')),
    start_date   TEXT    NOT NULL,
    start_time   TEXT,
    end_time     TEXT,
    repeat_days  INTEGER NOT NULL DEFAULT 0 CHECK (repeat_days BETWEEN 0 AND 127),
    repeat_until TEXT,
    task_id      TEXT    REFERENCES tasks (id) ON DELETE SET NULL,
    created_at   TEXT    NOT NULL,
    updated_at   TEXT    NOT NULL
);
CREATE INDEX ix_events_user_start ON events (user_id, start_date);

CREATE TABLE event_exceptions (
    event_id TEXT NOT NULL REFERENCES events (id) ON DELETE CASCADE,
    day      TEXT NOT NULL,
    PRIMARY KEY (event_id, day)
);

CREATE TABLE habits (
    id          TEXT PRIMARY KEY,
    user_id     TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name        TEXT    NOT NULL,
    description TEXT,
    days_mask   INTEGER NOT NULL CHECK (days_mask BETWEEN 1 AND 127),
    archived    INTEGER NOT NULL DEFAULT 0,
    created_at  TEXT    NOT NULL,
    updated_at  TEXT    NOT NULL
);
CREATE INDEX ix_habits_user ON habits (user_id);

CREATE TABLE habit_checks (
    habit_id   TEXT NOT NULL REFERENCES habits (id) ON DELETE CASCADE,
    day        TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (habit_id, day)
);

CREATE TABLE health_settings (
    user_id               TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    weekly_workout_target INTEGER CHECK (weekly_workout_target BETWEEN 1 AND 14),
    sleep_target_hours    INTEGER CHECK (sleep_target_hours BETWEEN 300 AND 1400),
    updated_at            TEXT    NOT NULL
);

CREATE TABLE health_workouts (
    id         TEXT PRIMARY KEY,
    user_id    TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    day        TEXT    NOT NULL,
    kind       TEXT    NOT NULL CHECK (kind IN ('STRENGTH', 'CARDIO', 'MOBILITY', 'SPORT', 'WALK', 'OTHER')),
    minutes    INTEGER NOT NULL CHECK (minutes BETWEEN 1 AND 600),
    intensity  INTEGER CHECK (intensity BETWEEN 1 AND 3),
    notes      TEXT,
    created_at TEXT    NOT NULL,
    updated_at TEXT    NOT NULL
);
CREATE INDEX ix_health_workouts_user ON health_workouts (user_id, day);

CREATE TABLE health_sleep (
    id         TEXT PRIMARY KEY,
    user_id    TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    day        TEXT    NOT NULL,
    hours      INTEGER NOT NULL CHECK (hours > 0 AND hours <= 2400),
    quality    INTEGER CHECK (quality BETWEEN 1 AND 5),
    notes      TEXT,
    created_at TEXT    NOT NULL,
    updated_at TEXT    NOT NULL,
    UNIQUE (user_id, day)
);

CREATE TABLE journal_entries (
    id         TEXT PRIMARY KEY,
    user_id    TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    day        TEXT    NOT NULL,
    kind       TEXT    NOT NULL CHECK (kind IN ('DAILY', 'REFLECTION', 'GRATITUDE', 'LEARNING', 'PROBLEM', 'IDEA')),
    title      TEXT,
    content    TEXT    NOT NULL,
    mood       INTEGER CHECK (mood BETWEEN 1 AND 5),
    energy     INTEGER CHECK (energy BETWEEN 1 AND 5),
    created_at TEXT    NOT NULL,
    updated_at TEXT    NOT NULL
);
CREATE INDEX ix_journal_entries_user ON journal_entries (user_id, day);

CREATE TABLE decisions (
    id            TEXT PRIMARY KEY,
    user_id       TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    title         TEXT NOT NULL,
    context       TEXT,
    problem       TEXT,
    alternatives  TEXT,
    decision      TEXT,
    justification TEXT,
    status        TEXT NOT NULL CHECK (status IN ('OPEN', 'DECIDED', 'REVIEWED')),
    decided_on    TEXT,
    review_date   TEXT,
    outcome       TEXT,
    lessons       TEXT,
    goal_id       TEXT REFERENCES goals (id) ON DELETE SET NULL,
    created_at    TEXT NOT NULL,
    updated_at    TEXT NOT NULL
);
CREATE INDEX ix_decisions_user ON decisions (user_id, status);

CREATE TABLE study_subjects (
    id                  TEXT PRIMARY KEY,
    user_id             TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name                TEXT    NOT NULL,
    kind                TEXT    NOT NULL CHECK (kind IN ('COLLEGE', 'PROGRAMMING', 'LANGUAGE', 'OTHER')),
    term                TEXT,
    teacher             TEXT,
    weekly_goal_minutes INTEGER CHECK (weekly_goal_minutes BETWEEN 1 AND 10080),
    level               INTEGER CHECK (level BETWEEN 0 AND 5),
    target_level        INTEGER CHECK (target_level BETWEEN 0 AND 5),
    archived            INTEGER NOT NULL DEFAULT 0,
    notes               TEXT,
    created_at          TEXT    NOT NULL,
    updated_at          TEXT    NOT NULL
);
CREATE UNIQUE INDEX ux_study_subjects_name ON study_subjects (user_id, lower(name));

CREATE TABLE study_assessments (
    id         TEXT PRIMARY KEY,
    user_id    TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    subject_id TEXT    NOT NULL REFERENCES study_subjects (id) ON DELETE CASCADE,
    kind       TEXT    NOT NULL CHECK (kind IN ('EXAM', 'ASSIGNMENT', 'PRESENTATION', 'PROJECT', 'OTHER')),
    title      TEXT    NOT NULL,
    due_date   TEXT    NOT NULL,
    weight     INTEGER CHECK (weight > 0),
    grade      INTEGER CHECK (grade >= 0),
    max_grade  INTEGER CHECK (max_grade > 0),
    done       INTEGER NOT NULL DEFAULT 0,
    notes      TEXT,
    created_at TEXT    NOT NULL,
    updated_at TEXT    NOT NULL,
    CHECK (grade IS NULL OR max_grade IS NULL OR grade <= max_grade)
);
CREATE INDEX ix_study_assessments_user ON study_assessments (user_id, due_date);

CREATE TABLE study_sessions (
    id         TEXT PRIMARY KEY,
    user_id    TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    subject_id TEXT    NOT NULL REFERENCES study_subjects (id) ON DELETE CASCADE,
    day        TEXT    NOT NULL,
    minutes    INTEGER NOT NULL CHECK (minutes BETWEEN 1 AND 1440),
    kind       TEXT    NOT NULL CHECK (kind IN ('STUDY', 'PRACTICE', 'PROJECT', 'REVIEW')),
    content    TEXT    NOT NULL,
    notes      TEXT,
    created_at TEXT    NOT NULL,
    updated_at TEXT    NOT NULL
);
CREATE INDEX ix_study_sessions_user ON study_sessions (user_id, day);

CREATE TABLE study_reviews (
    id         TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    session_id TEXT NOT NULL REFERENCES study_sessions (id) ON DELETE CASCADE,
    due_date   TEXT NOT NULL,
    done_at    TEXT,
    created_at TEXT NOT NULL
);
CREATE INDEX ix_study_reviews_user ON study_reviews (user_id, due_date);

CREATE TABLE study_materials (
    id         TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    subject_id TEXT NOT NULL REFERENCES study_subjects (id) ON DELETE CASCADE,
    title      TEXT NOT NULL,
    url        TEXT,
    notes      TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX ix_study_materials_subject ON study_materials (subject_id);

CREATE TABLE career_skills (
    id           TEXT PRIMARY KEY,
    user_id      TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name         TEXT    NOT NULL,
    kind         TEXT    NOT NULL CHECK (kind IN ('TECHNICAL', 'BEHAVIORAL')),
    level        INTEGER NOT NULL CHECK (level BETWEEN 1 AND 5),
    target_level INTEGER NOT NULL CHECK (target_level BETWEEN 1 AND 5),
    assessed_on  TEXT    NOT NULL,
    notes        TEXT,
    created_at   TEXT    NOT NULL,
    updated_at   TEXT    NOT NULL
);
CREATE UNIQUE INDEX ux_career_skills_name ON career_skills (user_id, lower(name));

CREATE TABLE career_skill_history (
    id         TEXT PRIMARY KEY,
    skill_id   TEXT    NOT NULL REFERENCES career_skills (id) ON DELETE CASCADE,
    day        TEXT    NOT NULL,
    level      INTEGER NOT NULL CHECK (level BETWEEN 1 AND 5),
    created_at TEXT    NOT NULL
);
CREATE INDEX ix_career_skill_history ON career_skill_history (skill_id, day);

CREATE TABLE career_entries (
    id           TEXT PRIMARY KEY,
    user_id      TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    kind         TEXT    NOT NULL CHECK (kind IN ('PROJECT', 'CERTIFICATION', 'COURSE', 'EXPERIENCE', 'ACHIEVEMENT', 'INTERVIEW')),
    title        TEXT    NOT NULL,
    organization TEXT,
    status       TEXT    NOT NULL CHECK (status IN ('PLANNED', 'IN_PROGRESS', 'DONE')),
    start_date   TEXT,
    end_date     TEXT,
    url          TEXT,
    description  TEXT,
    portfolio    INTEGER NOT NULL DEFAULT 0,
    created_at   TEXT    NOT NULL,
    updated_at   TEXT    NOT NULL,
    CHECK (end_date IS NULL OR start_date IS NULL OR end_date >= start_date)
);
CREATE INDEX ix_career_entries_user ON career_entries (user_id);

CREATE TABLE career_salary (
    id         TEXT PRIMARY KEY,
    user_id    TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    day        TEXT    NOT NULL,
    amount     INTEGER NOT NULL CHECK (amount > 0),
    kind       TEXT    NOT NULL CHECK (kind IN ('ACTUAL', 'TARGET')),
    note       TEXT,
    created_at TEXT    NOT NULL,
    updated_at TEXT    NOT NULL
);
CREATE INDEX ix_career_salary_user ON career_salary (user_id, day);
