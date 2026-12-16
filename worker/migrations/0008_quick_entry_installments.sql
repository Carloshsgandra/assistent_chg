-- Chaves do widget (só o hash), idempotência dos lançamentos rápidos e parcelamento.
CREATE TABLE fin_shortcut_keys (
    id           TEXT PRIMARY KEY,
    user_id      TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name         TEXT NOT NULL,
    key_hash     TEXT NOT NULL UNIQUE,
    created_at   TEXT NOT NULL,
    last_used_at TEXT
);
CREATE INDEX ix_fin_shortcut_keys_user ON fin_shortcut_keys (user_id);

ALTER TABLE fin_transactions ADD COLUMN client_ref TEXT;
ALTER TABLE fin_transactions ADD COLUMN installment_group TEXT;
CREATE UNIQUE INDEX ux_fin_transactions_client_ref ON fin_transactions (user_id, client_ref) WHERE client_ref IS NOT NULL;
CREATE INDEX ix_fin_transactions_installment ON fin_transactions (user_id, installment_group) WHERE installment_group IS NOT NULL;
