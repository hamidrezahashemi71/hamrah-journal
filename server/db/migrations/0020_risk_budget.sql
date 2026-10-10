-- 0020 — the daily risk budget's four settings (5L-B1; HAMRAH_LIVE_ASSISTANT_ADDENDUM_B v0.3, rulings B1, B3, B4).
--
-- Four columns on `account_guard_settings` (0018) and nothing else: no table is rebuilt, no row is deleted, and no
-- value a journal already holds is changed. Applied to his journal only by `pnpm db:migrate` (D-294).
--
--   budget_bp         R9    the daily risk budget, in basis points of the balance at broker-day start    NULL = off
--   lock_trigger_bp   R13   the day's P/L at which the profit lock begins, in basis points of the same    both NULL = off
--   lock_level_bp           the profit the stops must then keep; never above the trigger
--   rollover_minute   R14   when the broker's day ends, as a minute of the BROKER's day (0 … 1439)        NULL = off
--
-- ## What a row that already exists receives
--
-- A row here is thresholds he saved before the budget existed. It takes his current rules — 2%, +2%, +1% — which are
-- exactly what an account with no row is guarded by (`DEFAULT_GUARD_SETTINGS`, `shared/schemas/guard-settings.ts`);
-- `migrate-risk-budget.integration.test.ts` holds the two equal. `rollover_minute` stays NULL for every account: the
-- end of the broker's day is his to measure first (check V7), and R14 is off until he types it.
--
-- Every write names all four columns (`server/repository/guard-settings.ts`), so the DEFAULTs below are read by this
-- migration's existing rows and by nothing after it.
--
-- ## Why ADD COLUMN and not a rebuild
--
-- `scope-warden`'s ruling: a rebuild of a table of his live journal, for two cross-column rules, is the riskier trade.
-- SQLite accepts a CHECK on an added column that names other columns of the row, so both rules sit on the last lock
-- column, by name, and are proved at the table by the test above.

ALTER TABLE account_guard_settings ADD COLUMN budget_bp INTEGER DEFAULT 200
  CONSTRAINT budget_bp_in_range
  CHECK ( budget_bp IS NULL OR (typeof(budget_bp) = 'integer' AND budget_bp BETWEEN 1 AND 10000) );

ALTER TABLE account_guard_settings ADD COLUMN lock_trigger_bp INTEGER DEFAULT 200
  CONSTRAINT lock_trigger_bp_in_range
  CHECK ( lock_trigger_bp IS NULL OR (typeof(lock_trigger_bp) = 'integer' AND lock_trigger_bp BETWEEN 1 AND 10000) );

ALTER TABLE account_guard_settings ADD COLUMN lock_level_bp INTEGER DEFAULT 100
  CONSTRAINT lock_level_bp_in_range
  CHECK ( lock_level_bp IS NULL OR (typeof(lock_level_bp) = 'integer' AND lock_level_bp BETWEEN 1 AND 10000) )
  CONSTRAINT profit_lock_is_both_or_neither
  CHECK ( (lock_trigger_bp IS NULL) = (lock_level_bp IS NULL) )
  CONSTRAINT profit_lock_level_within_trigger
  CHECK ( lock_level_bp IS NULL OR lock_level_bp <= lock_trigger_bp );

ALTER TABLE account_guard_settings ADD COLUMN rollover_minute INTEGER
  CONSTRAINT rollover_is_a_minute_of_the_day
  CHECK ( rollover_minute IS NULL OR (typeof(rollover_minute) = 'integer' AND rollover_minute BETWEEN 0 AND 1439) );
