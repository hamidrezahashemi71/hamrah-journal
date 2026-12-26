-- 0097 — SIZE-CEIL-1: the four figures of the chat's sizing protocol that the journal did not hold, as settings (owner's
-- rulings R1 and R5 of 2026-12-23; the plan `specs\plans\SCAN-2_PLAN.md` revision B, Part 3, §C5 and §C9; D-1251).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. A new plan's size is to come from one ceiling, the chat's own (`risk_state.py`). Its frame, its symbol cap, its
-- day cap and its open-risk cap are already his settings (0094, `accounts`, 0040), and its base — the balance at the broker
-- day's start — is derived on every look, never stored. These four were constants of the script.
--
-- WHAT — four columns on `account_guard_settings`, edited in «قوانین روز» and saved by its own statement:
--   plan_min_bp              a ceiling below this share of the day-start balance is no plan. 10 is 0.10 %. NULL: off
--   day_stop_losses          this many losing trades end the day for new plans. NULL: off
--   day_stop_group_seconds   losing trades of one symbol and side that close within this many seconds count once. 0: never
--                            grouped — so it is NOT NULL; it means nothing while `day_stop_losses` is NULL
--   week_kill_r_hundredths   a symbol whose week stands at or below MINUS this many hundredths of R takes no new plan until
--                            Monday, 00:00 broker. Stored as a size, never negative: 400 is −4.00 R. NULL: off
--
-- Every row that exists takes the four defaults, which are the script's values — and the same numbers as
-- `DEFAULT_GUARD_SETTINGS` and the stored row's `.default()`s, so an account with no row, a row from before this file and
-- a row of an older backup are all judged alike (0020's rule).
--
-- ADDITIVE: no row moves, no table is rebuilt, and no figure of his frame changes. Nothing reads these columns yet
-- (GATE 4b session 1). No money, no balance and no image is touched; an account's delete takes its row as before.
-- Applied to his journal only by `pnpm db:migrate` (his release runs it), which takes a full image first (D-261b, D-294).

ALTER TABLE account_guard_settings ADD COLUMN plan_min_bp INTEGER DEFAULT 10
  CONSTRAINT plan_min_bp_in_range
  CHECK ( plan_min_bp IS NULL OR (typeof(plan_min_bp) = 'integer' AND plan_min_bp BETWEEN 1 AND 10000) );

ALTER TABLE account_guard_settings ADD COLUMN day_stop_losses INTEGER DEFAULT 2
  CONSTRAINT day_stop_losses_in_range
  CHECK ( day_stop_losses IS NULL OR (typeof(day_stop_losses) = 'integer' AND day_stop_losses BETWEEN 1 AND 99) );

ALTER TABLE account_guard_settings ADD COLUMN day_stop_group_seconds INTEGER NOT NULL DEFAULT 60
  CONSTRAINT day_stop_group_seconds_in_range
  CHECK ( typeof(day_stop_group_seconds) = 'integer' AND day_stop_group_seconds BETWEEN 0 AND 3600 );

ALTER TABLE account_guard_settings ADD COLUMN week_kill_r_hundredths INTEGER DEFAULT 400
  CONSTRAINT week_kill_r_hundredths_in_range
  CHECK ( week_kill_r_hundredths IS NULL OR (typeof(week_kill_r_hundredths) = 'integer' AND week_kill_r_hundredths BETWEEN 1 AND 100000) );
