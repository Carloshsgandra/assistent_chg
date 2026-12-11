-- Fase 3: assistente com IA — conversas, memória estruturada e ações que exigem confirmação.

CREATE TABLE ai_conversations (
    id              TEXT PRIMARY KEY,
    user_id         TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    title           TEXT NOT NULL,
    last_message_at TEXT NOT NULL,
    created_at      TEXT NOT NULL
);
CREATE INDEX ix_ai_conversations_user ON ai_conversations (user_id, last_message_at DESC);

-- Só o texto visível de cada turno é guardado; os blocos internos do modelo não são persistidos.
CREATE TABLE ai_messages (
    id              TEXT PRIMARY KEY,
    user_id         TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    conversation_id TEXT NOT NULL REFERENCES ai_conversations (id) ON DELETE CASCADE,
    role            TEXT NOT NULL CHECK (role IN ('USER', 'ASSISTANT')),
    content         TEXT NOT NULL,
    tools_used      TEXT,
    created_at      TEXT NOT NULL
);
CREATE INDEX ix_ai_messages_conversation ON ai_messages (conversation_id, created_at);

CREATE TABLE ai_memories (
    id         TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    category   TEXT NOT NULL CHECK (category IN ('PREFERENCE', 'FACT', 'ROUTINE', 'CONTEXT', 'OTHER')),
    content    TEXT NOT NULL,
    source     TEXT NOT NULL CHECK (source IN ('USER', 'ASSISTANT')),
    created_at TEXT NOT NULL
);
CREATE INDEX ix_ai_memories_user ON ai_memories (user_id, category);

-- Ações propostas pelo assistente. Nada é executado sem confirmação explícita do usuário.
CREATE TABLE ai_actions (
    id              TEXT PRIMARY KEY,
    user_id         TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    conversation_id TEXT REFERENCES ai_conversations (id) ON DELETE SET NULL,
    kind            TEXT NOT NULL CHECK (kind IN ('CREATE_TASK', 'PLAN_TASK', 'SAVE_MEMORY')),
    summary         TEXT NOT NULL,
    payload         TEXT NOT NULL,
    status          TEXT NOT NULL CHECK (status IN ('PENDING', 'CONFIRMED', 'REJECTED', 'FAILED')),
    result          TEXT,
    resolved_at     TEXT,
    created_at      TEXT NOT NULL
);
CREATE INDEX ix_ai_actions_user ON ai_actions (user_id, status, created_at DESC);

-- Chamadas ao modelo na última hora (limite de custo por usuário).
CREATE TABLE ai_calls (
    user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    at      TEXT NOT NULL
);
CREATE INDEX ix_ai_calls_user ON ai_calls (user_id, at);
