-- Fase 5: integração com Telegram (pareamento, preferências de notificação).

CREATE TABLE telegram_links (
    id              UUID PRIMARY KEY,
    user_id         UUID         NOT NULL UNIQUE REFERENCES users (id) ON DELETE CASCADE,
    chat_id         BIGINT       NOT NULL UNIQUE,
    username        VARCHAR(64),
    conversation_id UUID         REFERENCES ai_conversations (id) ON DELETE SET NULL,
    notify_daily    BOOLEAN      NOT NULL DEFAULT TRUE,
    daily_hour      INTEGER      NOT NULL DEFAULT 7 CHECK (daily_hour BETWEEN 0 AND 23),
    last_digest_on  DATE,
    created_at      TIMESTAMPTZ  NOT NULL,
    updated_at      TIMESTAMPTZ  NOT NULL,
    version         BIGINT       NOT NULL DEFAULT 0
);

-- Código de uso único, guardado só como hash SHA-256; expira em poucos minutos.
CREATE TABLE telegram_pairing_codes (
    id         UUID PRIMARY KEY,
    user_id    UUID         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    code_hash  VARCHAR(64)  NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ  NOT NULL,
    created_at TIMESTAMPTZ  NOT NULL,
    updated_at TIMESTAMPTZ  NOT NULL,
    version    BIGINT       NOT NULL DEFAULT 0
);
CREATE INDEX ix_telegram_pairing_user ON telegram_pairing_codes (user_id);
