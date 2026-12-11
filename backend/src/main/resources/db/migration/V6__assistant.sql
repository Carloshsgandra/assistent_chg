-- Fase 4: assistente com IA — conversas, memória estruturada e ações que exigem confirmação.

CREATE TABLE ai_conversations (
    id              UUID PRIMARY KEY,
    user_id         UUID         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    title           VARCHAR(120) NOT NULL,
    last_message_at TIMESTAMPTZ  NOT NULL,
    created_at      TIMESTAMPTZ  NOT NULL,
    updated_at      TIMESTAMPTZ  NOT NULL,
    version         BIGINT       NOT NULL DEFAULT 0
);
CREATE INDEX ix_ai_conversations_user ON ai_conversations (user_id, last_message_at DESC);

-- Somente o texto visível de cada turno é guardado; os blocos internos do provedor não são persistidos.
CREATE TABLE ai_messages (
    id              UUID PRIMARY KEY,
    user_id         UUID         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    conversation_id UUID         NOT NULL REFERENCES ai_conversations (id) ON DELETE CASCADE,
    role            VARCHAR(10)  NOT NULL CHECK (role IN ('USER', 'ASSISTANT')),
    content         TEXT         NOT NULL,
    tools_used      VARCHAR(500),
    created_at      TIMESTAMPTZ  NOT NULL,
    updated_at      TIMESTAMPTZ  NOT NULL,
    version         BIGINT       NOT NULL DEFAULT 0
);
CREATE INDEX ix_ai_messages_conversation ON ai_messages (conversation_id, created_at);

CREATE TABLE ai_memories (
    id         UUID PRIMARY KEY,
    user_id    UUID         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    category   VARCHAR(12)  NOT NULL CHECK (category IN ('PREFERENCE', 'FACT', 'ROUTINE', 'CONTEXT', 'OTHER')),
    content    VARCHAR(500) NOT NULL,
    source     VARCHAR(10)  NOT NULL CHECK (source IN ('USER', 'ASSISTANT')),
    created_at TIMESTAMPTZ  NOT NULL,
    updated_at TIMESTAMPTZ  NOT NULL,
    version    BIGINT       NOT NULL DEFAULT 0
);
CREATE INDEX ix_ai_memories_user ON ai_memories (user_id, category);

-- Ações propostas pelo assistente. Nada é executado sem confirmação explícita do usuário.
CREATE TABLE ai_actions (
    id              UUID PRIMARY KEY,
    user_id         UUID          NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    conversation_id UUID          REFERENCES ai_conversations (id) ON DELETE SET NULL,
    kind            VARCHAR(12)   NOT NULL CHECK (kind IN ('CREATE_TASK', 'PLAN_TASK', 'SAVE_MEMORY')),
    summary         VARCHAR(300)  NOT NULL,
    payload         TEXT          NOT NULL,
    status          VARCHAR(10)   NOT NULL CHECK (status IN ('PENDING', 'CONFIRMED', 'REJECTED', 'FAILED')),
    result          VARCHAR(300),
    resolved_at     TIMESTAMPTZ,
    created_at      TIMESTAMPTZ   NOT NULL,
    updated_at      TIMESTAMPTZ   NOT NULL,
    version         BIGINT        NOT NULL DEFAULT 0
);
CREATE INDEX ix_ai_actions_user ON ai_actions (user_id, status, created_at DESC);
