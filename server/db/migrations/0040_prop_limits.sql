-- 0040 — the prop firm's two limits: the most the open positions may risk, and the most they may be down floating
-- (PROP-1; owner's brief of 2026-10-19 and his answers of 2026-10-20, D-644).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. A prop account is closed by the firm's own figures, not his: the risk open to the stops and the floating loss,
-- each a percentage of the day's start balance or of the equity. The guard already measures both every tick
-- (`shared/live-guard/budget.ts`, `day-figures.ts`); R27 and R28 judge them against these two settings.
--
-- WHAT CHANGES, AND NOTHING ELSE. Three columns added to `account_guard_settings`. No table is rebuilt, no row is
-- deleted, and no value a journal already holds is changed. Applied to his journal only by `pnpm db:migrate` (D-294),
-- which takes the pre-migration image first (D-261b).
--
--   prop_open_risk_max_bp       R27: basis points of the basis. NULL is off — and every existing row starts off
--   prop_floating_loss_max_bp   R28: basis points of the basis. NULL is off
--   prop_basis                  what both are a percentage of: 'balance_sod' (the balance at broker-day start, the
--                               default) or 'equity_now' (the equity on the tick that judges)
--
-- Every write names the columns (`server/repository/guard-settings.ts`), so each DEFAULT is read by this migration's
-- existing rows and nothing after — the same values `DEFAULT_GUARD_SETTINGS` gives an account with no row.

ALTER TABLE account_guard_settings ADD COLUMN prop_open_risk_max_bp INTEGER DEFAULT NULL
  CONSTRAINT prop_open_risk_max_bp_in_range
  CHECK ( prop_open_risk_max_bp IS NULL OR (typeof(prop_open_risk_max_bp) = 'integer' AND prop_open_risk_max_bp BETWEEN 1 AND 10000) );

ALTER TABLE account_guard_settings ADD COLUMN prop_floating_loss_max_bp INTEGER DEFAULT NULL
  CONSTRAINT prop_floating_loss_max_bp_in_range
  CHECK ( prop_floating_loss_max_bp IS NULL OR (typeof(prop_floating_loss_max_bp) = 'integer' AND prop_floating_loss_max_bp BETWEEN 1 AND 10000) );

ALTER TABLE account_guard_settings ADD COLUMN prop_basis TEXT NOT NULL DEFAULT 'balance_sod'
  CONSTRAINT prop_basis_is_known
  CHECK ( prop_basis IN ('balance_sod', 'equity_now') );
