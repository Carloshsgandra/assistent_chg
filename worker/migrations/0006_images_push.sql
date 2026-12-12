-- Imagens dos objetivos (Vision Board) guardadas no próprio D1. O navegador reduz a imagem antes de enviar, e o
-- servidor recusa acima de 1,9 MB (o D1 aceita até 2 MB por valor).
CREATE TABLE images (
    id           TEXT PRIMARY KEY,
    user_id      TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    content_type TEXT NOT NULL CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp')),
    size         INTEGER NOT NULL,
    data         BLOB NOT NULL,
    created_at   TEXT NOT NULL
);
CREATE INDEX ix_images_user ON images (user_id);

-- Notificações push (Web Push): um registro por aparelho/navegador inscrito.
CREATE TABLE push_subscriptions (
    id         TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    endpoint   TEXT NOT NULL UNIQUE,
    p256dh     TEXT NOT NULL,
    auth       TEXT NOT NULL,
    label      TEXT,
    created_at TEXT NOT NULL,
    last_ok_at TEXT
);
CREATE INDEX ix_push_subscriptions_user ON push_subscriptions (user_id);

-- Preferências de notificação por conta. event_lead_minutes = 0 desliga os lembretes de compromisso.
CREATE TABLE push_prefs (
    user_id            TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    event_lead_minutes INTEGER NOT NULL DEFAULT 15 CHECK (event_lead_minutes BETWEEN 0 AND 240),
    daily              INTEGER NOT NULL DEFAULT 1 CHECK (daily IN (0, 1)),
    daily_hour         INTEGER NOT NULL DEFAULT 7 CHECK (daily_hour BETWEEN 0 AND 23),
    last_daily_on      TEXT,
    updated_at         TEXT NOT NULL
);

-- O que já foi avisado (evita lembrete repetido entre execuções do cron). Limpo diariamente.
CREATE TABLE push_sent (
    user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    key     TEXT NOT NULL,
    sent_at TEXT NOT NULL,
    PRIMARY KEY (user_id, key)
);
