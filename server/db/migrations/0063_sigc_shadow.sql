-- 0063 — every shadow signal's own backtest walk (SIG-C-SHADOW; the owner's brief of 2026-11-10 and his plan-mode rulings
-- Q1 and Q4, D-951).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. `signal_reconciliations` (0056) holds a signal only beside a trade of his: its trade id is NOT NULL and UNIQUE, its
-- `real_*` columns NOT NULL, the signal its PRIMARY KEY — a shadow signal he never traded cannot be kept there, and a row
-- without a trade on that key would make his later trade on the same signal lose its reconciliation to ON CONFLICT DO
-- NOTHING. The owner ruled a table of its own (Q1). Every SHADOW signal — any context — gets what the declared candidate
-- would have done with it, so the shadow phase can be read against the backtest without waiting for his trades.
--
-- WHAT CHANGES, AND NOTHING ELSE. One new table and its index. No table is rebuilt, no row is deleted, no value a journal
-- holds is changed. Applied to a journal only by `pnpm db:migrate` (D-294), which takes the pre-migration image first
-- (D-261b).
--
-- Machine-written by the weekly SIG-C pass, insert-only (as `signals`, D-863): it goes with its signal and its account
-- (ON DELETE CASCADE), is not one of the counts the account's delete confirmation names (D-351), and is in a backup.
--
--   signal_id            the signal (one row each, once its whole broker day can be walked)
--   day_rule             SIGNAL-1 §2's verdict in its day: TAKEN (the limit placed) · BUSY (an earlier taken trade still
--                        open) · CAPPED (the day already had two) · DAY_STOP (−2 % realised)
--   bt_outcome           the walk's leg 1: TARGET · STOP · BE · TIME, or UNFILLED (the E1 limit never filled in its 6 rows)
--   bt_fill_*/bt_exit_*  the fill (E1, its bar's minute) and leg 1's exit (price, the exit bar's minute) — NULL exactly when
--                        UNFILLED
--   bt_leg2_time         the minute leg 2 was added at +1R, NULL when it was not
--   lots_hundredths      leg 1's lots at the candidate's size: 1 % of `start_balance_minor` ÷ the signal's risk
--   lots2_hundredths     leg 2's lots when added, else 0
--   bt_net_minor         both legs' net with the candidate's costs (P's 0.30 spread, 6.30 a lot), the account's minor units
--   bt_r_hundredths      R = net ÷ 1 % of `start_balance_minor`, hundredths — the dollars beside it (RESEARCH_RULES R5)
--   start_balance_minor  the fixed opening balance every day is walked from (10 000.00, the owner's ruling Q4: no
--                        compounding, so no row depends on another day)

CREATE TABLE signal_shadow_outcomes (
  signal_id TEXT PRIMARY KEY REFERENCES signals(id) ON DELETE CASCADE,

  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,

  price_scale INTEGER NOT NULL
  CONSTRAINT shadow_outcome_scale_is_a_power_of_ten
  CHECK ( price_scale IN (1, 10, 100, 1000, 10000, 100000, 1000000, 10000000, 100000000) ),

  day_rule TEXT NOT NULL
  CONSTRAINT shadow_outcome_day_rule_is_known
  CHECK ( day_rule IN ('TAKEN', 'BUSY', 'CAPPED', 'DAY_STOP') ),

  bt_outcome TEXT NOT NULL
  CONSTRAINT shadow_outcome_is_known
  CHECK ( bt_outcome IN ('TARGET', 'STOP', 'BE', 'TIME', 'UNFILLED') ),

  bt_fill_time INTEGER CONSTRAINT shadow_outcome_fill_is_a_minute CHECK ( bt_fill_time IS NULL OR (typeof(bt_fill_time) = 'integer' AND bt_fill_time > 0 AND bt_fill_time % 60 = 0) ),
  bt_fill_scaled INTEGER CONSTRAINT shadow_outcome_fill_is_a_price CHECK ( bt_fill_scaled IS NULL OR (typeof(bt_fill_scaled) = 'integer' AND bt_fill_scaled > 0) ),
  bt_exit_time INTEGER CONSTRAINT shadow_outcome_exit_is_a_minute CHECK ( bt_exit_time IS NULL OR (typeof(bt_exit_time) = 'integer' AND bt_exit_time > 0 AND bt_exit_time % 60 = 0) ),
  bt_exit_scaled INTEGER CONSTRAINT shadow_outcome_exit_is_a_price CHECK ( bt_exit_scaled IS NULL OR (typeof(bt_exit_scaled) = 'integer' AND bt_exit_scaled > 0) ),
  bt_leg2_time INTEGER CONSTRAINT shadow_outcome_leg2_is_a_minute CHECK ( bt_leg2_time IS NULL OR (typeof(bt_leg2_time) = 'integer' AND bt_leg2_time > 0 AND bt_leg2_time % 60 = 0) ),

  lots_hundredths INTEGER NOT NULL
  CONSTRAINT shadow_outcome_lots_is_a_volume
  CHECK ( typeof(lots_hundredths) = 'integer' AND lots_hundredths > 0 ),

  lots2_hundredths INTEGER NOT NULL
  CONSTRAINT shadow_outcome_lots2_is_a_volume
  CHECK ( typeof(lots2_hundredths) = 'integer' AND lots2_hundredths >= 0 ),

  bt_net_minor INTEGER NOT NULL CONSTRAINT shadow_outcome_net_is_money CHECK ( typeof(bt_net_minor) = 'integer' ),
  bt_r_hundredths INTEGER NOT NULL CONSTRAINT shadow_outcome_r_is_whole CHECK ( typeof(bt_r_hundredths) = 'integer' ),

  start_balance_minor INTEGER NOT NULL
  CONSTRAINT shadow_outcome_start_is_money
  CHECK ( typeof(start_balance_minor) = 'integer' AND start_balance_minor > 0 ),

  computed_at TEXT NOT NULL
  CONSTRAINT shadow_outcome_computed_at_is_an_instant
  CHECK ( unixepoch(computed_at) IS NOT NULL AND (computed_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR computed_at GLOB '*Z') ),

  -- An unfilled walk has no fill, no exit and no figures; a filled one has all four, its exit at or after its fill.
  CONSTRAINT shadow_outcome_figures_go_with_a_fill
  CHECK ( (bt_outcome = 'UNFILLED') = (bt_fill_time IS NULL)
      AND (bt_outcome = 'UNFILLED') = (bt_fill_scaled IS NULL)
      AND (bt_outcome = 'UNFILLED') = (bt_exit_time IS NULL)
      AND (bt_outcome = 'UNFILLED') = (bt_exit_scaled IS NULL)
      AND (bt_outcome <> 'UNFILLED' OR (bt_r_hundredths = 0 AND bt_net_minor = 0))
      AND (bt_exit_time IS NULL OR bt_exit_time >= bt_fill_time) ),

  -- Leg 2 has its minute and its lots or neither, is added between the fill and the exit, and is what puts leg 1 at E1.
  CONSTRAINT shadow_outcome_leg2_is_whole
  CHECK ( (bt_leg2_time IS NULL) = (lots2_hundredths = 0)
      AND (bt_leg2_time IS NULL OR (bt_fill_time IS NOT NULL AND bt_leg2_time BETWEEN bt_fill_time AND bt_exit_time))
      AND (bt_outcome <> 'BE' OR bt_leg2_time IS NOT NULL) )
);

CREATE INDEX idx_signal_shadow_outcomes_account ON signal_shadow_outcomes(account_id);
