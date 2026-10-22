-- 0042 — the prop firm's own ceilings: its daily and total drawdown, the phase's target and its least trading days
-- (PROP-2; owner's brief of 2026-10-21 and his answers of the same day, D-672…).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. A FeneFX challenge is failed by the firm's figures — 5 % of equity lost in a broker day, 12 % below the initial
-- balance — and passed by its target and a least count of trading days. His own budget and halving stay the operating
-- rules and fire first; R30 and R31 are the ceilings behind them (`shared/live-guard/prop-drawdown.ts`), and the
-- account header carries the challenge's progress (`shared/prop-challenge/challenge.ts`).
--
-- WHAT CHANGES, AND NOTHING ELSE. Seven columns added to `account_guard_settings`. No table is rebuilt, no row is
-- deleted, and no value a journal already holds is changed. No balance or equity is stored (rule 2): every figure is
-- derived on each read; a breach is remembered by R30's and R31's own `alert_events` rows. Applied to his journal
-- only by `pnpm db:migrate` (D-294), which takes the pre-migration image first (D-261b).
--
--   prop_daily_dd_max_bp     R30: basis points of the day's start basis. NULL is off — every existing row starts off
--   prop_daily_dd_basis      that start basis: 'equity_sod' (the equity at broker midnight, the default) or
--                            'balance_sod' (the balance at broker-day start)
--   prop_total_dd_max_bp     R31: basis points of the initial balance or of the peak. NULL is off
--   prop_total_dd_mode       'static' (below the initial balance, the default) or 'trailing' (below R8's peak)
--   prop_phase               '1', '2' or 'funded' — a label he sets by hand; NULL is no challenge tracker
--   prop_target_bp           the phase's profit target, basis points of the initial balance. NULL is none
--   prop_min_trading_days    the least broker days with a closed position the phase asks for. NULL is none
--
-- Every write names the columns (`server/repository/guard-settings.ts`), so each DEFAULT is read by this migration's
-- existing rows and nothing after — the same values `DEFAULT_GUARD_SETTINGS` gives an account with no row.

ALTER TABLE account_guard_settings ADD COLUMN prop_daily_dd_max_bp INTEGER DEFAULT NULL
  CONSTRAINT prop_daily_dd_max_bp_in_range
  CHECK ( prop_daily_dd_max_bp IS NULL OR (typeof(prop_daily_dd_max_bp) = 'integer' AND prop_daily_dd_max_bp BETWEEN 1 AND 10000) );

ALTER TABLE account_guard_settings ADD COLUMN prop_daily_dd_basis TEXT NOT NULL DEFAULT 'equity_sod'
  CONSTRAINT prop_daily_dd_basis_is_known
  CHECK ( prop_daily_dd_basis IN ('equity_sod', 'balance_sod') );

ALTER TABLE account_guard_settings ADD COLUMN prop_total_dd_max_bp INTEGER DEFAULT NULL
  CONSTRAINT prop_total_dd_max_bp_in_range
  CHECK ( prop_total_dd_max_bp IS NULL OR (typeof(prop_total_dd_max_bp) = 'integer' AND prop_total_dd_max_bp BETWEEN 1 AND 10000) );

ALTER TABLE account_guard_settings ADD COLUMN prop_total_dd_mode TEXT NOT NULL DEFAULT 'static'
  CONSTRAINT prop_total_dd_mode_is_known
  CHECK ( prop_total_dd_mode IN ('static', 'trailing') );

ALTER TABLE account_guard_settings ADD COLUMN prop_phase TEXT DEFAULT NULL
  CONSTRAINT prop_phase_is_known
  CHECK ( prop_phase IS NULL OR prop_phase IN ('1', '2', 'funded') );

ALTER TABLE account_guard_settings ADD COLUMN prop_target_bp INTEGER DEFAULT NULL
  CONSTRAINT prop_target_bp_in_range
  CHECK ( prop_target_bp IS NULL OR (typeof(prop_target_bp) = 'integer' AND prop_target_bp BETWEEN 1 AND 10000) );

ALTER TABLE account_guard_settings ADD COLUMN prop_min_trading_days INTEGER DEFAULT NULL
  CONSTRAINT prop_min_trading_days_in_range
  CHECK ( prop_min_trading_days IS NULL OR (typeof(prop_min_trading_days) = 'integer' AND prop_min_trading_days BETWEEN 1 AND 365) );
