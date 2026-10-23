-- 0045 — an account can be a simulator's: `account_type` gains SIM (SIM-1, HAMRAH_SIM_SPEC.md SIM-D1, D-737).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. The simulator is his journal started a second time, in its own data root, playing a historical day (SIM-1).
-- The account he practises on there must say what it is, so that nothing simulated is ever counted as his: the WORK
-- journal refuses to start on a database holding a SIM account and refuses to restore a backup holding one (SIM-D7),
-- exports carry `mode` (SIM-D3), and a SIM account is created only inside a SIM journal (SIM-D2).
--
-- WHAT CHANGES, AND NOTHING ELSE. `accounts`' CHECK on `account_type` admits 'SIM' beside 'DEMO', 'LIVE', 'PROP'.
-- SQLite cannot alter a CHECK in place, so the table is rebuilt — the first rebuild of `accounts` — in D-085's
-- order: create `accounts_new` with the whole definition, copy every row naming every column on both sides, drop
-- `accounts`, rename `accounts_new` to `accounts`, recreate its one index. Never `RENAME TO accounts_old`: modern
-- SQLite rewrites the 19 foreign keys that reference `accounts` from other tables when it is renamed, and they would be
-- left pointing at the old name. The runner holds foreign keys OFF around this file and runs `foreign_key_check`
-- inside its transaction (D-084), so no cascade fires on the drop and a broken reference fails the migration.
--
-- Every other column is carried exactly as 0001, 0005, 0006, 0008 and 0016 defined it — its type, its NULL rule, its
-- DEFAULT and its CHECK — in its own position, so `SELECT *` reads the same row before and after. No row is changed,
-- added or removed; no account is a SIM account after this file. Applied to his journal only by `pnpm db:migrate`
-- (D-294), which takes the pre-migration image first (D-261b).

CREATE TABLE accounts_new (
  id                    TEXT PRIMARY KEY,
  name                  TEXT NOT NULL,
  account_type          TEXT NOT NULL CHECK (account_type IN ('DEMO','LIVE','PROP','SIM')),
  broker                TEXT NOT NULL,
  currency              TEXT NOT NULL DEFAULT 'USD',
  opened_on             TEXT NOT NULL,             -- 'YYYY-MM-DD' local
  initial_balance_minor INTEGER NOT NULL,          -- integer cents, never a float
  created_at            TEXT NOT NULL,             -- ISO-8601 with offset
  updated_at            TEXT NOT NULL,
  risk_pct_max_bp       INTEGER
    CHECK (risk_pct_max_bp IS NULL OR risk_pct_max_bp BETWEEN 1 AND 10000),
  rr_min_hundredths     INTEGER
    CHECK (rr_min_hundredths IS NULL OR rr_min_hundredths > 0),
  daily_loss_max_bp     INTEGER
    CHECK (daily_loss_max_bp IS NULL OR daily_loss_max_bp BETWEEN 1 AND 10000),
  mt5_account_number    INTEGER
    CHECK (mt5_account_number IS NULL OR mt5_account_number > 0),
  archived_at           TEXT
    CHECK (
      archived_at IS NULL OR (
        unixepoch(archived_at) IS NOT NULL
        AND archived_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]*'
        AND (archived_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR archived_at GLOB '*Z')
      )
    )
);

INSERT INTO accounts_new (
  id, name, account_type, broker, currency, opened_on, initial_balance_minor, created_at, updated_at,
  risk_pct_max_bp, rr_min_hundredths, daily_loss_max_bp, mt5_account_number, archived_at
)
SELECT
  id, name, account_type, broker, currency, opened_on, initial_balance_minor, created_at, updated_at,
  risk_pct_max_bp, rr_min_hundredths, daily_loss_max_bp, mt5_account_number, archived_at
FROM accounts;

DROP TABLE accounts;

ALTER TABLE accounts_new RENAME TO accounts;

CREATE UNIQUE INDEX idx_accounts_mt5 ON accounts(mt5_account_number)
  WHERE mt5_account_number IS NOT NULL;
