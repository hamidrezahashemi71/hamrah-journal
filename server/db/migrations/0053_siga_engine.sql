-- 0053 — what a #plan's if-then rules met, and Claude's blind quality label on each of the day's signals and plans (SIG-A
-- engine; the owner's amendment of 2026-10-30 and his plan-mode rulings of 2026-10-31, D-860…).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. PLAN-3 (0051) stores each built plan's execution rules — invalidation, the 1R action, the leg-2 condition, the
-- exit time — and nothing evaluates them. The review and STATS-1 must be able to tell a plan invalidated before its exit
-- from one that held, so the journal now watches each open plan's rules on MetaTrader's settled bars and KEEPS each one
-- that fired, with the bar or minute that fired it — written, shown as one calm line, never alerted, never an order or a
-- stop move (D-388). And whether Claude can tell a good setup from a poor one is measured, not assumed: one blind call
-- after the day labels each signal and plan high or low from what was known before entry; STATS-1 compares the labels
-- with the realised R. A label never changes a weight, a grade or anything else.
--
-- WHAT CHANGES, AND NOTHING ELSE. Two new tables. No table is rebuilt, no row is deleted, no value a journal holds is
-- changed. Applied to his journal only by `pnpm db:migrate` (D-294), which takes the pre-migration image first (D-261b).
--
-- Both are machine-written, as `signals` is: each goes with its account (ON DELETE CASCADE) and with the row it is about,
-- and neither is one of the counts the account's delete confirmation names — he wrote none of it. A card's delete is a
-- mark (D-218), so a deleted plan keeps what fired on it and its label, and its restore brings them back whole; a plan
-- destroyed for good (`deleteCardPermanently`, D-224) takes them with it, as it takes its revisions. Both are
-- in a backup (`server/backup/`). Both are insert-only: `server/signals/shadow-only.test.ts` holds that no file in
-- `server/` updates or deletes either.
--
-- ## 1. `plan_condition_events` — one row per rule that fired, per plan, never changed
--
--   card_id              the #plan whose rule fired
--   symbol, side         the plan's, as they were when it fired
--   condition            INVALIDATION · ONE_R · LEG2 · EXIT_BY_TIME — each fires once per plan (UNIQUE below)
--   invalidation_kind    the plan's rule, for an INVALIDATION only: M5_CLOSE_BEYOND · TRADES_BEYOND
--   fired_time           the minute it became known, BROKER clock (seconds as if that wall clock were UTC): an M5 bar's
--                        close (bar + 300), an M1 bar's close (bar + 60), the quote's minute, a leg-2 key bar's close, or
--                        the exit instant itself
--   bar_time             the bar that fired it — the M5 or M1 bar of an INVALIDATION, the M5 signal bar of a LEG2; NULL
--                        for ONE_R and EXIT_BY_TIME, which no bar fires
--   level_scaled         what it was judged against: the invalidation level, or the 1R price — NULL otherwise
--   price_scaled         what crossed it: the M5 close, the M1 bar's low (LONG) / high (SHORT), the quote (bid for a LONG,
--                        ask for a SHORT), or the leg-2 signal's E1 — NULL for EXIT_BY_TIME
--   price_scale          the scale both prices are at
--   broker_offset_minutes  the broker's offset from UTC when it fired: fired_time − offset × 60 is the instant
--   broker_day           the calendar day of fired_time
--   detected_at          when the journal found it

CREATE TABLE plan_condition_events (
  id TEXT PRIMARY KEY
  CONSTRAINT plan_condition_id_is_an_id
  CHECK ( typeof(id) = 'text' AND length(id) = 36 ),

  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,

  card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,

  symbol TEXT NOT NULL
  CONSTRAINT plan_condition_symbol_is_a_symbol
  CHECK ( typeof(symbol) = 'text' AND length(symbol) BETWEEN 1 AND 32 ),

  side TEXT NOT NULL
  CONSTRAINT plan_condition_side_is_known
  CHECK ( side IN ('LONG', 'SHORT') ),

  condition TEXT NOT NULL
  CONSTRAINT plan_condition_is_known
  CHECK ( condition IN ('INVALIDATION', 'ONE_R', 'LEG2', 'EXIT_BY_TIME') ),

  invalidation_kind TEXT
  CONSTRAINT plan_condition_invalidation_kind_is_known
  CHECK ( invalidation_kind IS NULL OR invalidation_kind IN ('M5_CLOSE_BEYOND', 'TRADES_BEYOND') ),

  fired_time INTEGER NOT NULL
  CONSTRAINT plan_condition_fired_time_is_a_minute
  CHECK ( typeof(fired_time) = 'integer' AND fired_time > 0 AND fired_time % 60 = 0 ),

  bar_time INTEGER
  CONSTRAINT plan_condition_bar_time_is_a_minute
  CHECK ( bar_time IS NULL OR (typeof(bar_time) = 'integer' AND bar_time > 0 AND bar_time % 60 = 0 AND bar_time < fired_time) ),

  level_scaled INTEGER
  CONSTRAINT plan_condition_level_is_a_price
  CHECK ( level_scaled IS NULL OR (typeof(level_scaled) = 'integer' AND level_scaled > 0) ),

  price_scaled INTEGER
  CONSTRAINT plan_condition_price_is_a_price
  CHECK ( price_scaled IS NULL OR (typeof(price_scaled) = 'integer' AND price_scaled > 0) ),

  price_scale INTEGER NOT NULL
  CONSTRAINT plan_condition_scale_is_a_power_of_ten
  CHECK ( price_scale IN (1, 10, 100, 1000, 10000, 100000, 1000000, 10000000, 100000000) ),

  broker_offset_minutes INTEGER NOT NULL
  CONSTRAINT plan_condition_offset_is_a_quarter_hour
  CHECK ( typeof(broker_offset_minutes) = 'integer' AND broker_offset_minutes % 15 = 0 AND broker_offset_minutes BETWEEN -840 AND 840 ),

  broker_day TEXT NOT NULL
  CONSTRAINT plan_condition_day_is_its_minutes_day
  CHECK ( broker_day IS date(fired_time, 'unixepoch') ),

  detected_at TEXT NOT NULL
  CONSTRAINT plan_condition_detected_at_is_an_instant
  CHECK ( unixepoch(detected_at) IS NOT NULL AND (detected_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR detected_at GLOB '*Z') ),

  -- What each condition carries, and nothing it does not.
  CONSTRAINT plan_condition_kind_goes_with_an_invalidation
  CHECK ( (condition = 'INVALIDATION') = (invalidation_kind IS NOT NULL) ),

  CONSTRAINT plan_condition_bar_goes_with_a_bar_rule
  CHECK ( (condition IN ('INVALIDATION', 'LEG2')) = (bar_time IS NOT NULL) ),

  CONSTRAINT plan_condition_level_goes_with_a_level_rule
  CHECK ( (condition IN ('INVALIDATION', 'ONE_R')) = (level_scaled IS NOT NULL) ),

  CONSTRAINT plan_condition_price_goes_with_a_market_rule
  CHECK ( (condition = 'EXIT_BY_TIME') = (price_scaled IS NULL) ),

  -- An invalidation's price lies strictly beyond its level on the losing side; 1R's quote at or beyond the 1R price.
  CONSTRAINT plan_condition_price_is_beyond_its_level
  CHECK ( condition NOT IN ('INVALIDATION', 'ONE_R')
       OR (condition = 'INVALIDATION' AND side = 'LONG' AND price_scaled < level_scaled)
       OR (condition = 'INVALIDATION' AND side = 'SHORT' AND price_scaled > level_scaled)
       OR (condition = 'ONE_R' AND side = 'LONG' AND price_scaled >= level_scaled)
       OR (condition = 'ONE_R' AND side = 'SHORT' AND price_scaled <= level_scaled) ),

  CONSTRAINT plan_condition_once_per_plan
  UNIQUE (card_id, condition)
);

CREATE INDEX idx_plan_condition_events_day ON plan_condition_events(account_id, broker_day, fired_time);

-- ## 2. `ai_quality_labels` — Claude's blind label on one signal or one plan, the first one kept
--
-- Written by the one quality call after the day (`server/ai/quality.ts`), whose pack holds only what was known before
-- entry — never a fill, a result, a rule that fired or a later edit — so a label is a prediction, not hindsight (the
-- owner's ruling). One per signal and one per plan: a later call labels only what is still unlabelled, and never
-- relabels — no asking again until it says «high».
--
--   signal_id / card_id  the shadow signal, or the #plan — exactly one of the two
--   broker_day           the day the call judged
--   label                HIGH · LOW
--   why                  Claude's one sentence, 1–200 characters
--   message_id           the answer it came in — which call, which model, what it cost
--   labelled_at          when it was kept

CREATE TABLE ai_quality_labels (
  id TEXT PRIMARY KEY
  CONSTRAINT ai_quality_label_id_is_an_id
  CHECK ( typeof(id) = 'text' AND length(id) = 36 ),

  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,

  broker_day TEXT NOT NULL
  CONSTRAINT ai_quality_label_day_is_a_day
  CHECK ( broker_day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' ),

  signal_id TEXT REFERENCES signals(id) ON DELETE CASCADE,

  card_id TEXT REFERENCES cards(id) ON DELETE CASCADE,

  label TEXT NOT NULL
  CONSTRAINT ai_quality_label_is_known
  CHECK ( label IN ('HIGH', 'LOW') ),

  why TEXT NOT NULL
  CONSTRAINT ai_quality_label_why_is_one_sentence
  CHECK ( typeof(why) = 'text' AND length(why) BETWEEN 1 AND 200 ),

  message_id TEXT NOT NULL REFERENCES ai_messages(id) ON DELETE CASCADE,

  labelled_at TEXT NOT NULL
  CONSTRAINT ai_quality_label_labelled_at_is_an_instant
  CHECK ( unixepoch(labelled_at) IS NOT NULL AND (labelled_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR labelled_at GLOB '*Z') ),

  CONSTRAINT ai_quality_label_is_on_one_thing
  CHECK ( (signal_id IS NULL) <> (card_id IS NULL) ),

  CONSTRAINT ai_quality_label_once_per_signal
  UNIQUE (signal_id),

  CONSTRAINT ai_quality_label_once_per_plan
  UNIQUE (card_id)
);

CREATE INDEX idx_ai_quality_labels_day ON ai_quality_labels(account_id, broker_day);
