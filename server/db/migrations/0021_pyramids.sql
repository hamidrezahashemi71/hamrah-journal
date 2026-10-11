-- 0021 — pyramids (5L-B2; HAMRAH_LIVE_ASSISTANT_ADDENDUM_B v0.3 §4, §7, §8; rulings B6, B7, B8).
--
-- One setting, two columns on `cards`, and two new tables. No table is rebuilt, no row is deleted, and no value a
-- journal already holds is changed. Applied to his journal only by `pnpm db:migrate` (D-294), which takes the
-- pre-migration image first (D-261b).
--
-- ## 1. `account_guard_settings.max_adds` — R12
--
-- The most adds one pyramid may have: 2 is three legs (ruling B8). NULL switches R12 off; 0 allows no add at all.
-- A row that already exists takes 2, which is what an account with no row is guarded by (`DEFAULT_GUARD_SETTINGS`);
-- `migrate-pyramids.integration.test.ts` holds the two equal. Every write names the column
-- (`server/repository/guard-settings.ts`), so the DEFAULT is read by this migration's existing rows and nothing after.

ALTER TABLE account_guard_settings ADD COLUMN max_adds INTEGER DEFAULT 2
  CONSTRAINT max_adds_in_range
  CHECK ( max_adds IS NULL OR (typeof(max_adds) = 'integer' AND max_adds BETWEEN 0 AND 10) );

-- ## 2. `cards.pyramid_id`, `cards.leg_index` — which pyramid a #trade is a leg of
--
-- Derived by the day sync from MetaTrader's deals (`shared/pyramids.ts`) and shown as a proposal he can correct — in
-- the sync's preview, and afterwards in the trade's own form. So, unlike every other broker fact on a card, these two
-- are his to change.
--
--   pyramid_id   the `DEAL:` ticket of the pyramid's first leg's opening deal — for leg 1, the card's own `mt5_ticket`
--   leg_index    1 for the first leg, 2 for the first add, …
--
-- Both or neither. Every card that exists keeps NULL / NULL: nothing is back-filled, because a pyramid is only ever
-- proposed from a read of the deals, and a card he typed by hand has none.

ALTER TABLE cards ADD COLUMN pyramid_id TEXT
  CONSTRAINT pyramid_only_on_a_trade
  CHECK ( pyramid_id IS NULL OR kind = 'TRADE' )
  CONSTRAINT pyramid_id_is_a_deal_ticket
  CHECK ( pyramid_id IS NULL OR (pyramid_id GLOB 'DEAL:[1-9]*' AND substr(pyramid_id, 6) NOT GLOB '*[^0-9]*' AND length(pyramid_id) <= 25) );

ALTER TABLE cards ADD COLUMN leg_index INTEGER
  CONSTRAINT leg_index_goes_with_its_pyramid
  CHECK ( (leg_index IS NULL) = (pyramid_id IS NULL) )
  CONSTRAINT leg_index_is_a_leg
  CHECK ( leg_index IS NULL OR (typeof(leg_index) = 'integer' AND leg_index BETWEEN 1 AND 99) );

-- ## 3. `pyramid_legs` — what the guard saw of each leg, once, when it first could size it
--
-- A leg's allowed risk depends on the room there was **when leg 1 was sized** (q = 1 − r1 / R0). That room cannot be
-- rebuilt afterwards — the stops it was made of have moved — so the guard writes it down the first tick the leg's risk
-- is known. R11 judges a leg against this row, the sizing panel reads the pyramid's base from it, and a journal
-- restarted mid-day finds its memory here. It is also H-PYR-1's record of every pyramid (Addendum §8); no report reads
-- it yet. `alert_events` cannot hold it: a leg inside its formula fires no alert, and still has to be remembered.
--
--   position_id         MetaTrader's position number — one row per position of an account, for good
--   pyramid_id          the `DEAL:` ticket of leg 1's opening deal, as on the cards
--   room_before_minor   R as it stood before this leg: the room left once it was open, plus what it used. May be
--                       negative — he can be over his budget
--   allowed_risk_minor  what the formula allowed this leg. NULL when an earlier leg's row is missing: not guessed
--   risk_minor          entry → stop × volume as first seen, without the cost of closing. The LIVE measure, never a
--                       card's recorded risk (Addendum §3)
--
-- No symbol and no direction: the pyramid's ticket and the position number recover both from the deals or the cards.

CREATE TABLE pyramid_legs (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,

  position_id INTEGER NOT NULL
  CONSTRAINT leg_position_is_a_position_number
  CHECK ( typeof(position_id) = 'integer' AND position_id > 0 ),

  broker_day TEXT NOT NULL
  CONSTRAINT leg_broker_day_is_a_day
  CHECK ( broker_day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' ),

  pyramid_id TEXT NOT NULL
  CONSTRAINT leg_pyramid_id_is_a_deal_ticket
  CHECK ( pyramid_id GLOB 'DEAL:[1-9]*' AND substr(pyramid_id, 6) NOT GLOB '*[^0-9]*' AND length(pyramid_id) <= 25 ),

  leg_index INTEGER NOT NULL
  CONSTRAINT leg_row_index_is_a_leg
  CHECK ( typeof(leg_index) = 'integer' AND leg_index BETWEEN 1 AND 99 ),

  room_before_minor INTEGER NOT NULL
  CONSTRAINT leg_room_is_an_integer
  CHECK ( typeof(room_before_minor) = 'integer' ),

  allowed_risk_minor INTEGER
  CONSTRAINT leg_allowed_risk_is_not_negative
  CHECK ( allowed_risk_minor IS NULL OR (typeof(allowed_risk_minor) = 'integer' AND allowed_risk_minor >= 0) ),

  risk_minor INTEGER NOT NULL
  CONSTRAINT leg_risk_is_not_negative
  CHECK ( typeof(risk_minor) = 'integer' AND risk_minor >= 0 ),

  broker_time TEXT NOT NULL
  CONSTRAINT leg_broker_time_has_no_offset
  CHECK ( broker_time GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]' ),

  occurred_at TEXT NOT NULL
  CONSTRAINT leg_occurred_at_is_an_instant
  CHECK ( unixepoch(occurred_at) IS NOT NULL
      AND (occurred_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR occurred_at GLOB '*Z') ),

  PRIMARY KEY (account_id, position_id)
);

CREATE INDEX idx_pyramid_legs_day ON pyramid_legs(account_id, broker_day);

-- ## 4. `profit_lock_days` — a day the profit lock began on, and how far it went afterwards
--
-- H-PYR-1b (Addendum §8): on every day the lock triggers, the day's P/L at the trigger, its final P/L, and the most
-- it reached in between — to compare, later, the lock against simply closing everything at the trigger. The peak is a
-- reading of a live figure and exists nowhere once the positions are closed, so the guard keeps it while it watches.
-- One row per account and broker day, written when R13 fires and moved forward by each tick after it.
--
--   trigger_day_pnl_minor   the day's P/L, floating included, when the lock began — what closing everything there kept
--   peak_day_pnl_minor      the highest the day's P/L has stood since; never below the trigger's
--   last_day_pnl_minor      the day's P/L at the last tick of that broker day the guard saw — its final figure, as far
--                           as the journal was running
--
-- None of the three is a balance, and none is read back into any figure: they are a record for a report.

CREATE TABLE profit_lock_days (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,

  broker_day TEXT NOT NULL
  CONSTRAINT lock_broker_day_is_a_day
  CHECK ( broker_day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' ),

  trigger_day_pnl_minor INTEGER NOT NULL
  CONSTRAINT lock_trigger_pnl_is_an_integer
  CHECK ( typeof(trigger_day_pnl_minor) = 'integer' ),

  peak_day_pnl_minor INTEGER NOT NULL
  CONSTRAINT lock_peak_is_not_below_the_trigger
  CHECK ( typeof(peak_day_pnl_minor) = 'integer' AND peak_day_pnl_minor >= trigger_day_pnl_minor ),

  peak_broker_time TEXT NOT NULL
  CONSTRAINT lock_peak_time_has_no_offset
  CHECK ( peak_broker_time GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]' ),

  last_day_pnl_minor INTEGER NOT NULL
  CONSTRAINT lock_last_is_not_above_the_peak
  CHECK ( typeof(last_day_pnl_minor) = 'integer' AND last_day_pnl_minor <= peak_day_pnl_minor ),

  last_broker_time TEXT NOT NULL
  CONSTRAINT lock_last_time_has_no_offset
  CHECK ( last_broker_time GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]' ),

  PRIMARY KEY (account_id, broker_day)
);
