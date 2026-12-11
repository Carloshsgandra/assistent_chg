-- Fase 3: faculdade/estudos e carreira.

CREATE TABLE study_subjects (
    id                  UUID PRIMARY KEY,
    user_id             UUID          NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name                VARCHAR(120)  NOT NULL,
    kind                VARCHAR(12)   NOT NULL CHECK (kind IN ('COLLEGE', 'PROGRAMMING', 'LANGUAGE', 'OTHER')),
    term                VARCHAR(40),
    teacher             VARCHAR(120),
    weekly_goal_minutes INTEGER       CHECK (weekly_goal_minutes BETWEEN 1 AND 10080),
    level               INTEGER       CHECK (level BETWEEN 0 AND 5),
    target_level        INTEGER       CHECK (target_level BETWEEN 0 AND 5),
    archived            BOOLEAN       NOT NULL DEFAULT FALSE,
    notes               TEXT,
    created_at          TIMESTAMPTZ   NOT NULL,
    updated_at          TIMESTAMPTZ   NOT NULL,
    version             BIGINT        NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX ux_study_subjects_name ON study_subjects (user_id, lower(name));

CREATE TABLE study_assessments (
    id         UUID PRIMARY KEY,
    user_id    UUID          NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    subject_id UUID          NOT NULL REFERENCES study_subjects (id) ON DELETE CASCADE,
    kind       VARCHAR(12)   NOT NULL CHECK (kind IN ('EXAM', 'ASSIGNMENT', 'PRESENTATION', 'PROJECT', 'OTHER')),
    title      VARCHAR(160)  NOT NULL,
    due_date   DATE          NOT NULL,
    weight     NUMERIC(5, 2) CHECK (weight > 0),
    grade      NUMERIC(6, 2) CHECK (grade >= 0),
    max_grade  NUMERIC(6, 2) CHECK (max_grade > 0),
    done       BOOLEAN       NOT NULL DEFAULT FALSE,
    notes      TEXT,
    created_at TIMESTAMPTZ   NOT NULL,
    updated_at TIMESTAMPTZ   NOT NULL,
    version    BIGINT        NOT NULL DEFAULT 0,
    CHECK (grade IS NULL OR max_grade IS NULL OR grade <= max_grade)
);
CREATE INDEX ix_study_assessments_user ON study_assessments (user_id, due_date);

CREATE TABLE study_sessions (
    id         UUID PRIMARY KEY,
    user_id    UUID          NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    subject_id UUID          NOT NULL REFERENCES study_subjects (id) ON DELETE CASCADE,
    day        DATE          NOT NULL,
    minutes    INTEGER       NOT NULL CHECK (minutes BETWEEN 1 AND 1440),
    kind       VARCHAR(10)   NOT NULL CHECK (kind IN ('STUDY', 'PRACTICE', 'PROJECT', 'REVIEW')),
    content    VARCHAR(300)  NOT NULL,
    notes      TEXT,
    created_at TIMESTAMPTZ   NOT NULL,
    updated_at TIMESTAMPTZ   NOT NULL,
    version    BIGINT        NOT NULL DEFAULT 0
);
CREATE INDEX ix_study_sessions_user ON study_sessions (user_id, day);

-- Revisões espaçadas geradas a partir de uma sessão (1, 7 e 30 dias).
CREATE TABLE study_reviews (
    id         UUID PRIMARY KEY,
    user_id    UUID          NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    session_id UUID          NOT NULL REFERENCES study_sessions (id) ON DELETE CASCADE,
    due_date   DATE          NOT NULL,
    done_at    TIMESTAMPTZ,
    created_at TIMESTAMPTZ   NOT NULL
);
CREATE INDEX ix_study_reviews_user ON study_reviews (user_id, due_date) WHERE done_at IS NULL;

CREATE TABLE study_materials (
    id         UUID PRIMARY KEY,
    user_id    UUID          NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    subject_id UUID          NOT NULL REFERENCES study_subjects (id) ON DELETE CASCADE,
    title      VARCHAR(160)  NOT NULL,
    url        VARCHAR(500),
    notes      TEXT,
    created_at TIMESTAMPTZ   NOT NULL,
    updated_at TIMESTAMPTZ   NOT NULL,
    version    BIGINT        NOT NULL DEFAULT 0
);
CREATE INDEX ix_study_materials_subject ON study_materials (subject_id);

CREATE TABLE career_skills (
    id           UUID PRIMARY KEY,
    user_id      UUID          NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name         VARCHAR(80)   NOT NULL,
    kind         VARCHAR(10)   NOT NULL CHECK (kind IN ('TECHNICAL', 'BEHAVIORAL')),
    level        INTEGER       NOT NULL CHECK (level BETWEEN 1 AND 5),
    target_level INTEGER       NOT NULL CHECK (target_level BETWEEN 1 AND 5),
    assessed_on  DATE          NOT NULL,
    notes        TEXT,
    created_at   TIMESTAMPTZ   NOT NULL,
    updated_at   TIMESTAMPTZ   NOT NULL,
    version      BIGINT        NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX ux_career_skills_name ON career_skills (user_id, lower(name));

CREATE TABLE career_skill_history (
    id         UUID PRIMARY KEY,
    skill_id   UUID          NOT NULL REFERENCES career_skills (id) ON DELETE CASCADE,
    day        DATE          NOT NULL,
    level      INTEGER       NOT NULL CHECK (level BETWEEN 1 AND 5),
    created_at TIMESTAMPTZ   NOT NULL
);
CREATE INDEX ix_career_skill_history ON career_skill_history (skill_id, day);

CREATE TABLE career_entries (
    id           UUID PRIMARY KEY,
    user_id      UUID          NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    kind         VARCHAR(14)   NOT NULL CHECK (kind IN ('PROJECT', 'CERTIFICATION', 'COURSE', 'EXPERIENCE', 'ACHIEVEMENT', 'INTERVIEW')),
    title        VARCHAR(160)  NOT NULL,
    organization VARCHAR(120),
    status       VARCHAR(12)   NOT NULL CHECK (status IN ('PLANNED', 'IN_PROGRESS', 'DONE')),
    start_date   DATE,
    end_date     DATE,
    url          VARCHAR(500),
    description  TEXT,
    portfolio    BOOLEAN       NOT NULL DEFAULT FALSE,
    created_at   TIMESTAMPTZ   NOT NULL,
    updated_at   TIMESTAMPTZ   NOT NULL,
    version      BIGINT        NOT NULL DEFAULT 0,
    CHECK (end_date IS NULL OR start_date IS NULL OR end_date >= start_date)
);
CREATE INDEX ix_career_entries_user ON career_entries (user_id);

CREATE TABLE career_salary (
    id         UUID PRIMARY KEY,
    user_id    UUID           NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    day        DATE           NOT NULL,
    amount     NUMERIC(14, 2) NOT NULL CHECK (amount > 0),
    kind       VARCHAR(8)     NOT NULL CHECK (kind IN ('ACTUAL', 'TARGET')),
    note       VARCHAR(200),
    created_at TIMESTAMPTZ    NOT NULL,
    updated_at TIMESTAMPTZ    NOT NULL,
    version    BIGINT         NOT NULL DEFAULT 0
);
CREATE INDEX ix_career_salary_user ON career_salary (user_id, day);
