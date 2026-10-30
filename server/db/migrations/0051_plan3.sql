-- 0051 — a #plan's grade, where each of its figures came from, and the rules it is to be executed by (PLAN-3; the
-- owner's brief and plan-mode rulings of 2026-10-30, D-835…D-839).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. Execution is his second-weakest skill by the week's data: entry before the edge, stop inside the edge, a pyramid
-- leg without its precondition. «ساخت #plan» now fills every execution blank of a plan from the bar pack and named
-- formulas — never from the model, never 2× the stop — so the plan must remember, per figure, which source or formula
-- gave it (so «دستی» can be told from «از سقف دیروز»), the grade the size was weighted by, and the if-then rules written
-- in advance. SIG-A evaluates the rules later; this only stores them.
--
-- WHAT CHANGES, AND NOTHING ELSE. Seven columns added to `cards`, four to `account_guard_settings`. No table is rebuilt,
-- no row is deleted, no value a journal holds is changed: every existing card reads NULL in each new column — true,
-- none was built from a scenario — and every settings row reads the defaults below. Applied to his journal only by
-- `pnpm db:migrate` (D-294), which takes the pre-migration image first (D-261b).
--
-- ## `cards` — seven columns, `ALTER TABLE … ADD COLUMN`, the shape of 0043 (a CHECK naming `kind` is held by
-- `sqlite-add-column-check.integration.test.ts`)
--
--   grade                      A, B or C — the plan's quality as the size was weighted by (Jeff's "allocation"). Set by
--                              rule from the context and the news, changed by his hand. On a #trade: copied from its
--                              plan when the two are linked, once, so a later edit of the plan cannot regrade an outcome.
--   plan_sources               JSON object — the derivation a plan was built from: the bar pack's ATR, the named entry
--                              level, the structure, and each figure's source with the value it derived (`shared/schemas/
--                              plan-sources.ts`). A figure on the card that differs from its derived value reads «دستی».
--                              Written once, when the plan is created; NULL on a plan typed by hand.
--   invalidation_kind          M5_CLOSE_BEYOND (an M5 bar closes beyond the level) or TRADES_BEYOND (price trades beyond
--   invalidation_level_scaled  it, SP2L's «کف پایین‌تر از کف بیس»). The level is the structure, at the instrument's scale.
--                              Both or neither. The side is the plan's: below for a LONG, above for a SHORT.
--   at_1r_action               BREAKEVEN or PARTIAL_BREAKEVEN — what he does when price reaches 1R.
--   leg2_condition             FRESH_M5_SIGNAL (a second leg only on a fresh M5 signal in the plan's direction, with the
--                              first at break-even — Addendum B, B6) or NONE.
--   exit_by_minute             0…1439, a minute of HIS day, the clock R7's hours are on: out by then.
-- The five rule columns are written once with the plan, from the derivation; NULL on a plan typed by hand.

ALTER TABLE cards ADD COLUMN grade TEXT DEFAULT NULL
  CONSTRAINT grade_only_on_a_plan_or_trade
  CHECK ( grade IS NULL OR kind IN ('PLAN', 'TRADE') )
  CONSTRAINT grade_is_known
  CHECK ( grade IS NULL OR grade IN ('A', 'B', 'C') );

ALTER TABLE cards ADD COLUMN plan_sources TEXT DEFAULT NULL
  CONSTRAINT plan_sources_only_on_a_plan
  CHECK ( plan_sources IS NULL OR kind = 'PLAN' )
  CONSTRAINT plan_sources_is_an_object
  CHECK ( plan_sources IS NULL OR (json_valid(plan_sources) AND json_type(plan_sources) = 'object') );

ALTER TABLE cards ADD COLUMN invalidation_kind TEXT DEFAULT NULL
  CONSTRAINT invalidation_only_on_a_plan
  CHECK ( invalidation_kind IS NULL OR kind = 'PLAN' )
  CONSTRAINT invalidation_kind_is_known
  CHECK ( invalidation_kind IS NULL OR invalidation_kind IN ('M5_CLOSE_BEYOND', 'TRADES_BEYOND') );

ALTER TABLE cards ADD COLUMN invalidation_level_scaled INTEGER DEFAULT NULL
  CONSTRAINT invalidation_level_goes_with_its_kind
  CHECK ( (invalidation_level_scaled IS NULL) = (invalidation_kind IS NULL) )
  CONSTRAINT invalidation_level_is_a_price
  CHECK ( invalidation_level_scaled IS NULL OR (typeof(invalidation_level_scaled) = 'integer' AND invalidation_level_scaled > 0) );

ALTER TABLE cards ADD COLUMN at_1r_action TEXT DEFAULT NULL
  CONSTRAINT at_1r_only_on_a_plan
  CHECK ( at_1r_action IS NULL OR kind = 'PLAN' )
  CONSTRAINT at_1r_action_is_known
  CHECK ( at_1r_action IS NULL OR at_1r_action IN ('BREAKEVEN', 'PARTIAL_BREAKEVEN') );

ALTER TABLE cards ADD COLUMN leg2_condition TEXT DEFAULT NULL
  CONSTRAINT leg2_only_on_a_plan
  CHECK ( leg2_condition IS NULL OR kind = 'PLAN' )
  CONSTRAINT leg2_condition_is_known
  CHECK ( leg2_condition IS NULL OR leg2_condition IN ('FRESH_M5_SIGNAL', 'NONE') );

ALTER TABLE cards ADD COLUMN exit_by_minute INTEGER DEFAULT NULL
  CONSTRAINT exit_by_only_on_a_plan
  CHECK ( exit_by_minute IS NULL OR kind = 'PLAN' )
  CONSTRAINT exit_by_is_a_minute_of_the_day
  CHECK ( exit_by_minute IS NULL OR (typeof(exit_by_minute) = 'integer' AND exit_by_minute BETWEEN 0 AND 1439) );

-- ## `account_guard_settings` — four factors, in hundredths of ATR(14, M5) (owner's ruling: k = 1.00 for all three
-- setup types — the SP2L checklist v2 §11 «− ATR»; BLSH and TREND have no figure in the checklist)
--
--   stop_atr_sp2l_hundredths    the stop's buffer beyond the structure, by the plan's setup type
--   stop_atr_blsh_hundredths
--   stop_atr_trend_hundredths
--   entry_far_atr_hundredths    K: an entry farther than K × ATR from the plan's level warns «ورود دور از سطح پلن»
--                               (owner's brief: 0.5)

ALTER TABLE account_guard_settings ADD COLUMN stop_atr_sp2l_hundredths INTEGER NOT NULL DEFAULT 100
  CONSTRAINT stop_atr_sp2l_in_range
  CHECK ( typeof(stop_atr_sp2l_hundredths) = 'integer' AND stop_atr_sp2l_hundredths BETWEEN 10 AND 500 );

ALTER TABLE account_guard_settings ADD COLUMN stop_atr_blsh_hundredths INTEGER NOT NULL DEFAULT 100
  CONSTRAINT stop_atr_blsh_in_range
  CHECK ( typeof(stop_atr_blsh_hundredths) = 'integer' AND stop_atr_blsh_hundredths BETWEEN 10 AND 500 );

ALTER TABLE account_guard_settings ADD COLUMN stop_atr_trend_hundredths INTEGER NOT NULL DEFAULT 100
  CONSTRAINT stop_atr_trend_in_range
  CHECK ( typeof(stop_atr_trend_hundredths) = 'integer' AND stop_atr_trend_hundredths BETWEEN 10 AND 500 );

ALTER TABLE account_guard_settings ADD COLUMN entry_far_atr_hundredths INTEGER NOT NULL DEFAULT 50
  CONSTRAINT entry_far_atr_in_range
  CHECK ( typeof(entry_far_atr_hundredths) = 'integer' AND entry_far_atr_hundredths BETWEEN 10 AND 500 );
