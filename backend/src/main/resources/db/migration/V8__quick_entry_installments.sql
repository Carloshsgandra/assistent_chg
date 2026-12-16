-- Chaves do atalho/widget (só o hash é guardado), idempotência dos lançamentos rápidos e parcelamento.
CREATE TABLE fin_shortcut_keys (
    id           UUID PRIMARY KEY,
    user_id      UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name         VARCHAR(60) NOT NULL,
    key_hash     VARCHAR(64) NOT NULL UNIQUE,
    created_at   TIMESTAMPTZ NOT NULL,
    updated_at   TIMESTAMPTZ NOT NULL,
    last_used_at TIMESTAMPTZ,
    version      BIGINT      NOT NULL DEFAULT 0
);
CREATE INDEX ix_fin_shortcut_keys_user ON fin_shortcut_keys (user_id);

ALTER TABLE fin_transactions ADD COLUMN client_ref VARCHAR(64);
ALTER TABLE fin_transactions ADD COLUMN installment_group UUID;
CREATE UNIQUE INDEX ux_fin_transactions_client_ref ON fin_transactions (user_id, client_ref) WHERE client_ref IS NOT NULL;
CREATE INDEX ix_fin_transactions_installment ON fin_transactions (user_id, installment_group) WHERE installment_group IS NOT NULL;
