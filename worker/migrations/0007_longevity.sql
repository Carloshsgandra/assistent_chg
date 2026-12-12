-- Fase 7: funcionar sozinho por muito tempo.
-- Estado do sistema (ex.: modelo de IA trocado automaticamente quando o configurado sai do ar).
CREATE TABLE system_kv (
    key        TEXT PRIMARY KEY,
    value      TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

-- Última execução de cada rotina do cron. failures = falhas seguidas; alerted = já avisou o dono.
CREATE TABLE job_runs (
    job           TEXT PRIMARY KEY,
    last_run_at   TEXT,
    last_ok_at    TEXT,
    last_error_at TEXT,
    last_error    TEXT,
    failures      INTEGER NOT NULL DEFAULT 0,
    alerted       INTEGER NOT NULL DEFAULT 0
);

-- Fechamento do dia por push: hábitos pendentes, diário e (aos domingos) a revisão da semana.
ALTER TABLE push_prefs ADD COLUMN evening INTEGER NOT NULL DEFAULT 1 CHECK (evening IN (0, 1));
ALTER TABLE push_prefs ADD COLUMN evening_hour INTEGER NOT NULL DEFAULT 21 CHECK (evening_hour BETWEEN 0 AND 23);
ALTER TABLE push_prefs ADD COLUMN last_evening_on TEXT;

-- Backup semanal dos dados (JSON) no chat do Telegram, por escolha do usuário.
ALTER TABLE telegram_links ADD COLUMN backup_weekly INTEGER NOT NULL DEFAULT 0 CHECK (backup_weekly IN (0, 1));
ALTER TABLE telegram_links ADD COLUMN last_backup_on TEXT;
