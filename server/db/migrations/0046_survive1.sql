-- 0046 — alive for tomorrow: the strategy's worst drawdown for the survival cap (R32), whether the prop gives a second
-- chance, the setups an account may trade, and the "alive tomorrow" state each position was first seen with
-- (SURVIVE-1; owner's brief of 2026-10-27 from Michael Toma, his answers and plan-mode rulings of 2026-10-28, D-777…).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. Size, not win rate, is what ends an account: a risk per trade set from the strategy's own worst drawdown cannot
-- carry the prop's total limit away (`shared/survive/survival-risk.ts`). And the answer the guard gives — "if every open
-- stop is hit now, do I still trade tomorrow?" — depends on live equity and stops that cannot be rebuilt afterwards, so
-- the state a position entered with is written once, in the tick, beside the leg's room (`pyramid_legs`, 0021's reason).
--
-- WHAT CHANGES, AND NOTHING ELSE. Four columns added to `account_guard_settings`, one to `pyramid_legs`. No table is
-- rebuilt, no row is deleted, and no value a journal already holds is changed. No money figure is stored (rule 2): the
-- worst case is derived on every read; only the state it gave is kept. Applied to his journal only by `pnpm db:migrate`
-- (D-294), which takes the pre-migration image first (D-261b).
--
--   strategy_max_dd_r_hundredths  R32: the strategy's worst drawdown in R, hundredths (1100 is 11 R), entered from the
--                                 backtest. NULL is off — every existing row starts off
--   survival_safety_hundredths    R32's safety factor, hundredths (150 is 1.5); 1.00 … 5.00
--   prop_chance_again             1 when a breach of the total limit still leaves a second chance, 0 when it ends the
--                                 account (FeneFX Trial: no — the default)
--   allowed_setups                the setup NAMES this account trades, a JSON array; NULL is any setup. The table holds
--                                 that it is an array; which names it holds is `shared/schemas/prop-rules.ts`'s to refuse
--   pyramid_legs.survive_state    'yes', 'at_risk', 'no' or 'unknown' — the answer when the position was first seen,
--                                 the new position already in the worst case. NULL is "not recorded": every leg seen
--                                 before this migration, never read as 'yes'
--
-- Every write names the columns (`server/repository/guard-settings.ts`), so each DEFAULT is read by this migration's
-- existing rows and nothing after — the same values `DEFAULT_GUARD_SETTINGS` gives an account with no row.

ALTER TABLE account_guard_settings ADD COLUMN strategy_max_dd_r_hundredths INTEGER DEFAULT NULL
  CONSTRAINT strategy_max_dd_r_in_range
  CHECK ( strategy_max_dd_r_hundredths IS NULL OR (typeof(strategy_max_dd_r_hundredths) = 'integer' AND strategy_max_dd_r_hundredths BETWEEN 1 AND 10000) );

ALTER TABLE account_guard_settings ADD COLUMN survival_safety_hundredths INTEGER NOT NULL DEFAULT 150
  CONSTRAINT survival_safety_in_range
  CHECK ( typeof(survival_safety_hundredths) = 'integer' AND survival_safety_hundredths BETWEEN 100 AND 500 );

ALTER TABLE account_guard_settings ADD COLUMN prop_chance_again INTEGER NOT NULL DEFAULT 0
  CONSTRAINT prop_chance_again_is_a_switch
  CHECK ( typeof(prop_chance_again) = 'integer' AND prop_chance_again IN (0, 1) );

ALTER TABLE account_guard_settings ADD COLUMN allowed_setups TEXT DEFAULT NULL
  CONSTRAINT allowed_setups_is_an_array
  CHECK ( allowed_setups IS NULL OR (json_valid(allowed_setups) AND json_type(allowed_setups) = 'array') );

ALTER TABLE pyramid_legs ADD COLUMN survive_state TEXT DEFAULT NULL
  CONSTRAINT leg_survive_state_is_known
  CHECK ( survive_state IS NULL OR survive_state IN ('yes', 'at_risk', 'no', 'unknown') );
