-- 0079 — a #plan's structural cancel, its own expiry time, and the plan that closes by its structural cancel's touch
-- (PLAN-CANCEL-1A; the owner's brief of 2026-11-20 13:32, his rulings of 13:43 and 13:57, and his plan-mode answers of
-- the same day; D-1043 … D-1046).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. His standing rule since 2026-11-20: every plan names its structural cancel — the price at which a plan that has
-- not filled is void — and why; and he writes the plan's own expiry time beside it. Until now both were text in the
-- plan's body (#P-M0ESF: «لغو ساختاری ⇥ لمس 3560.00», «چرا ⇥ …», «اعتبار زمانی»): nothing watched the level and the order
-- did not know it. They become fields of the plan; the send dialog opens with them; the condition engine (D-860) watches
-- the level on settled M1 bars; a plan never placed closes by itself on the touch, with its own cause.
--
-- WHAT CHANGES, AND ONLY THIS:
--
--   1. Three columns added to `cards` — NULL on every existing row; added, so no rebuild (D-227, D-232); the CHECKs
--      naming `kind` and `entry_price_scaled` are the shape of 0051's and 0068's (`target_rule`), held by
--      `sqlite-add-column-check.integration.test.ts`:
--
--        structural_cancel_price_scaled  «لغو ساختاری»: the level, at the instrument's scale, as the plan's prices. Its
--                                        side is read against the entry, never stored: below the entry, a touch is
--                                        at or below it (LE); above, at or above it (GE) — so a level needs an entry
--                                        and is never equal to it. A tracked field (FIELD-1E): his to write and edit.
--        structural_cancel_reason        «چرا»: one line he writes — no line end, no tab, no NUL, no Unicode line or
--                                        paragraph separator (the form turns a pasted tab into a space) — trimmed of
--                                        spaces, 1–200 characters; only beside a level. A tracked field.
--        plan_expiry_broker_minute       «ساعت انقضا»: 0…1439, a minute of the BROKER's clock — the send dialog's own
--                                        cancel-time clock (HH:MM «ساعت بروکر», UX-10C), never his. It prefills that
--                                        field, and a plan never placed closes «منقضی شد» at it (his answer). Its own
--                                        field: it needs no level. A tracked field.
--
--      A LATER REBUILD OF `cards` (as 0030 and 0057 did) must carry these three columns with their CHECKs — one names
--      `entry_price_scaled` — and every trigger 0067, 0068 and 0071 created (0068's warning, data-integrity-reviewer).
--
--   2. `plan_condition_events` rebuilt (SQLite cannot ALTER a CHECK): `plan_condition_is_known` widened to
--      STRUCTURAL_CANCEL — a touch of the structural level, inclusive, on a settled M1 bar (its low for LE, its high for
--      GE) — and one column, `cancel_when` (GE | LE), the side the touch was judged on, set for that condition and no
--      other. The pairing CHECKs carry it: a bar and a level, as an INVALIDATION; the bar's extreme at or beyond the
--      level by `cancel_when`; and an M1 bar's close as its minute (`bar_time + 60`), the only bar it is judged on. Every
--      other constraint, the UNIQUE (still once per plan and condition — D-860's "kept
--      once": after his «باز کردن دوباره» the structural cancel is spent, and an edit of the level does not arm it
--      again) and the one index are 0053's, word for word; every row is copied as it was, NULL in the new column.
--
--   3. `plan_closures` rebuilt: `closure_source_is_known` widened to STRUCTURAL «لغو ساختاری» — a plan never placed (no
--      order, or only refusals) closed by itself on its structural cancel's touch, by the lapse rule (`lapseOf`,
--      D-1030), with its holds. No broker evidence: the `*_iff_broker` CHECKs refuse any, as on WITHDRAWN, EXPIRED and
--      LAPSED. «باز کردن دوباره» lifts it as it lifts those three (the repository's rule). Every other constraint is
--      0077's, word for word; every row is copied as it was.
--
-- Both rebuilds are this codebase's recipe (0002 … 0077): the table created anew, every row copied, the old one dropped
-- and the new one renamed — run by `migrate()` with foreign keys suspended outside the transaction and
-- `foreign_key_check` inside it (`migrate.ts`). Nothing references either table, and no trigger or index names either
-- beyond its own keys and `idx_plan_condition_events_day`, recreated below. The only views naming them are analytics'
-- TEMP `v_trades_enriched` and `v_plans_enriched`, installed per connection and never stored: a connection holding them
-- cannot run the RENAME (SQLite refuses, the transaction unwinds whole) — no caller of `migrate()` installs them (0057's
-- and 0077's note).
--
-- No money, no balance and no image is touched. Applied to his journal only by `pnpm db:migrate` (his release runs it),
-- which takes a full image of the database first (D-261b, D-294).

ALTER TABLE cards ADD COLUMN structural_cancel_price_scaled INTEGER DEFAULT NULL
  CONSTRAINT structural_cancel_only_on_a_plan
  CHECK ( structural_cancel_price_scaled IS NULL OR kind = 'PLAN' )
  CONSTRAINT structural_cancel_is_a_price
  CHECK ( structural_cancel_price_scaled IS NULL OR (typeof(structural_cancel_price_scaled) = 'integer' AND structural_cancel_price_scaled > 0) )
  CONSTRAINT structural_cancel_is_read_against_the_entry
  CHECK ( structural_cancel_price_scaled IS NULL OR (entry_price_scaled IS NOT NULL AND structural_cancel_price_scaled <> entry_price_scaled) );

ALTER TABLE cards ADD COLUMN structural_cancel_reason TEXT DEFAULT NULL
  CONSTRAINT structural_cancel_reason_goes_with_its_level
  CHECK ( structural_cancel_reason IS NULL OR structural_cancel_price_scaled IS NOT NULL )
  CONSTRAINT structural_cancel_reason_is_one_line
  CHECK ( structural_cancel_reason IS NULL OR (
        typeof(structural_cancel_reason) = 'text'
    AND length(structural_cancel_reason) BETWEEN 1 AND 200
    AND instr(structural_cancel_reason, char(10)) = 0
    AND instr(structural_cancel_reason, char(13)) = 0
    AND instr(structural_cancel_reason, char(9)) = 0
    AND instr(structural_cancel_reason, char(0)) = 0
    AND instr(structural_cancel_reason, char(8232)) = 0
    AND instr(structural_cancel_reason, char(8233)) = 0
    AND trim(structural_cancel_reason, ' ') = structural_cancel_reason ) );

ALTER TABLE cards ADD COLUMN plan_expiry_broker_minute INTEGER DEFAULT NULL
  CONSTRAINT plan_expiry_only_on_a_plan
  CHECK ( plan_expiry_broker_minute IS NULL OR kind = 'PLAN' )
  CONSTRAINT plan_expiry_is_a_minute_of_the_day
  CHECK ( plan_expiry_broker_minute IS NULL OR (typeof(plan_expiry_broker_minute) = 'integer' AND plan_expiry_broker_minute BETWEEN 0 AND 1439) );

CREATE TABLE plan_condition_events_new (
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
  CHECK ( condition IN ('INVALIDATION', 'ONE_R', 'LEG2', 'EXIT_BY_TIME', 'STRUCTURAL_CANCEL') ),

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

  -- The side a structural cancel's touch was judged on: LE (the level below the entry), GE (above it).
  cancel_when TEXT
  CONSTRAINT plan_condition_cancel_when_is_known
  CHECK ( cancel_when IS NULL OR cancel_when IN ('GE', 'LE') ),

  -- What each condition carries, and nothing it does not.
  CONSTRAINT plan_condition_kind_goes_with_an_invalidation
  CHECK ( (condition = 'INVALIDATION') = (invalidation_kind IS NOT NULL) ),

  CONSTRAINT plan_condition_side_goes_with_a_structural_cancel
  CHECK ( (condition = 'STRUCTURAL_CANCEL') = (cancel_when IS NOT NULL) ),

  -- A structural cancel is judged on M1 bars only: its minute is its bar's close.
  CONSTRAINT plan_condition_structural_cancel_is_an_m1_bar
  CHECK ( condition <> 'STRUCTURAL_CANCEL' OR fired_time = bar_time + 60 ),

  CONSTRAINT plan_condition_bar_goes_with_a_bar_rule
  CHECK ( (condition IN ('INVALIDATION', 'LEG2', 'STRUCTURAL_CANCEL')) = (bar_time IS NOT NULL) ),

  CONSTRAINT plan_condition_level_goes_with_a_level_rule
  CHECK ( (condition IN ('INVALIDATION', 'ONE_R', 'STRUCTURAL_CANCEL')) = (level_scaled IS NOT NULL) ),

  CONSTRAINT plan_condition_price_goes_with_a_market_rule
  CHECK ( (condition = 'EXIT_BY_TIME') = (price_scaled IS NULL) ),

  -- An invalidation's price lies strictly beyond its level on the losing side; 1R's quote at or beyond the 1R price; a
  -- structural cancel's bar extreme at or beyond its level, on the side it was judged on (a touch, inclusive).
  CONSTRAINT plan_condition_price_is_beyond_its_level
  CHECK ( condition NOT IN ('INVALIDATION', 'ONE_R', 'STRUCTURAL_CANCEL')
       OR (condition = 'INVALIDATION' AND side = 'LONG' AND price_scaled < level_scaled)
       OR (condition = 'INVALIDATION' AND side = 'SHORT' AND price_scaled > level_scaled)
       OR (condition = 'ONE_R' AND side = 'LONG' AND price_scaled >= level_scaled)
       OR (condition = 'ONE_R' AND side = 'SHORT' AND price_scaled <= level_scaled)
       OR (condition = 'STRUCTURAL_CANCEL' AND cancel_when = 'LE' AND price_scaled <= level_scaled)
       OR (condition = 'STRUCTURAL_CANCEL' AND cancel_when = 'GE' AND price_scaled >= level_scaled) ),

  CONSTRAINT plan_condition_once_per_plan
  UNIQUE (card_id, condition)
);

INSERT INTO plan_condition_events_new (
  id, account_id, card_id, symbol, side, condition, invalidation_kind, fired_time, bar_time, level_scaled, price_scaled,
  price_scale, broker_offset_minutes, broker_day, detected_at, cancel_when
)
SELECT
  id, account_id, card_id, symbol, side, condition, invalidation_kind, fired_time, bar_time, level_scaled, price_scaled,
  price_scale, broker_offset_minutes, broker_day, detected_at, NULL
FROM plan_condition_events;

DROP TABLE plan_condition_events;
ALTER TABLE plan_condition_events_new RENAME TO plan_condition_events;

CREATE INDEX idx_plan_condition_events_day ON plan_condition_events(account_id, broker_day, fired_time);

CREATE TABLE plan_closures_new (
  id          TEXT PRIMARY KEY,
  card_id     TEXT NOT NULL UNIQUE REFERENCES cards(id) ON DELETE CASCADE,

  source      TEXT NOT NULL
  CONSTRAINT closure_source_is_known
  CHECK ( source IN ('BROKER','WITHDRAWN','EXPIRED','LAPSED','STRUCTURAL') ),

  order_ticket TEXT
  CONSTRAINT order_ticket_iff_broker
  CHECK ( (source = 'BROKER') = (order_ticket IS NOT NULL) )
  CONSTRAINT order_ticket_is_an_order
  CHECK ( order_ticket IS NULL OR (
          order_ticket GLOB 'ORDER:[1-9]*'
      AND substr(order_ticket, instr(order_ticket, ':') + 1) NOT GLOB '*[^0-9]*' ) ),

  order_state TEXT
  CONSTRAINT order_state_iff_broker
  CHECK ( (source = 'BROKER') = (order_state IS NOT NULL) )
  CONSTRAINT order_state_ended_unfilled
  CHECK ( order_state IS NULL OR order_state IN ('CANCELED','EXPIRED','REJECTED') ),

  -- The broker's own stamp of the order's end, verbatim and with no offset — as `cards.mt5_broker_time`.
  broker_time TEXT
  CONSTRAINT broker_time_iff_broker
  CHECK ( (source = 'BROKER') = (broker_time IS NOT NULL) )
  CONSTRAINT closure_broker_time_has_no_offset
  CHECK ( broker_time IS NULL OR
          broker_time GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]' ),

  -- The instant the plan closed, with its offset: the order's end converted, or the moment he — or the journal — closed it.
  closed_at TEXT NOT NULL
  CONSTRAINT closed_at_is_an_instant
  CHECK ( unixepoch(closed_at) IS NOT NULL
      AND (closed_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR closed_at GLOB '*Z') ),

  created_at TEXT NOT NULL
  CONSTRAINT closure_created_at_is_an_instant
  CHECK ( unixepoch(created_at) IS NOT NULL
      AND (created_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR created_at GLOB '*Z') )
);

INSERT INTO plan_closures_new (id, card_id, source, order_ticket, order_state, broker_time, closed_at, created_at)
SELECT id, card_id, source, order_ticket, order_state, broker_time, closed_at, created_at FROM plan_closures;

DROP TABLE plan_closures;
ALTER TABLE plan_closures_new RENAME TO plan_closures;
