-- 0041 — the day's rules beside the guard's thresholds: which moods end his day (Q1), and whether the balance shows
-- while the day runs (G8) (GREEN-2; owner's brief of 2026-10-21, D-662…D-669).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. JOURNAL_REVIEW_FENEFX_96938 §6 Q1: a GREEDY or IMPATIENT mood logged is the end of the day — on both red days he
-- had logged it hours before the loss. §5 G8: the balance seen during the day feeds the "withdrawal dream", so on a prop
-- account it is hidden by default. Both are per-account settings, stored where his other day rules are.
--
-- WHAT CHANGES, AND NOTHING ELSE. Two columns added to `account_guard_settings`. No table is rebuilt, no row is deleted,
-- and no value a journal already holds is changed. Applied to his journal only by `pnpm db:migrate` (D-294), which
-- takes the pre-migration image first (D-261b).
--
--   end_moods         the moods that end the day, as a JSON array of the names `day_moods` takes (0038's CHECK). The
--                     default is his three, in the picker's order: IMPATIENT, GREEDY, ANGRY. An empty array switches
--                     the gate off. The table
--                     holds that it is an array; which names it holds is `shared/schemas/guard-settings.ts`'s to refuse,
--                     on every read and every write — a CHECK cannot walk an array (D-663).
--   balance_intraday  1 shows the balance during the day, 0 hides it; NULL is "by the account's type": hidden on a PROP
--                     account, shown on any other (D-664). Every existing row starts NULL, so nothing is back-filled and
--                     a later change of type is followed.
--
-- Every write names the columns (`server/repository/guard-settings.ts`), so each DEFAULT is read by this migration's
-- existing rows and nothing after — the same values `DEFAULT_GUARD_SETTINGS` gives an account with no row.

ALTER TABLE account_guard_settings ADD COLUMN end_moods TEXT NOT NULL DEFAULT '["IMPATIENT","GREEDY","ANGRY"]'
  CONSTRAINT end_moods_is_an_array
  CHECK ( json_valid(end_moods) AND json_type(end_moods) = 'array' );

ALTER TABLE account_guard_settings ADD COLUMN balance_intraday INTEGER DEFAULT NULL
  CONSTRAINT balance_intraday_is_a_switch
  CHECK ( balance_intraday IS NULL OR (typeof(balance_intraday) = 'integer' AND balance_intraday IN (0, 1)) );
