-- 0015 — the #balance kind, plan closures, the broker clock's history, and D-307's history (day 23B-3).
--
-- Migrations are APPEND-ONLY. Never edit this file once it has run anywhere; add a new
-- numbered file instead.
--
-- One migration, one hand-over (CLAUDE.md rule 19), for everything day sync's last half needs a table for.
-- `scope-warden` split the behaviour across 23B-3 / 23B-4 / 23B-5 and kept the schema whole here, so the owner
-- runs `pnpm db:migrate` once. Every column below is one the owner ruled; none is speculative (D-346).
--
-- ## 1. `cards` rebuilt: the BALANCE kind and its amount
--
-- A deposit or a withdrawal is a card that moves the BALANCE and nothing else (D-340): never profit, never loss.
-- So it gets its own column, `amount_minor` — signed, a deposit positive and a withdrawal negative, as the
-- broker's balance row is — and never `profit_minor`/`loss_minor`, which are a result's and only a result's.
--
-- SQLite cannot ALTER the kind CHECK, so this is 0014's rebuild template once more: `cards_new`, every column
-- named on both sides, `DROP`, `RENAME`, every index recreated. The DDL is copied from `sqlite_master` of a
-- journal migrated through 0014, not reassembled from fourteen files. The runner turns the foreign keys off
-- outside the transaction and runs `foreign_key_check` inside it (`migrate.ts`), so `card_images`' cascade
-- cannot fire on the DROP.
--
-- Changed, and nothing else:
--   * `kind IN (…)` gains 'BALANCE'.
--   * `amount_minor` is new: `amount_only_on_a_balance`, `balance_has_an_amount` (NOT NULL and never 0 on one —
--     a balance row of nothing is not a fact).
--   * `broker_time_only_on_a_trade` widens to BALANCE (the deposit's broker stamp). **The name stays**, for 0014's
--     reason: a refusal or a test that names a constraint keeps naming the same one.
--
-- The kind has no behaviour until 23B-4: nothing writes a BALANCE row before then, and `amount_minor` is not
-- yet in the repository's column list, so every read and write of `cards` is unchanged by this file.
--
-- Every existing row passes: no row is a BALANCE, `amount_minor` is new (NULL everywhere), and the widened
-- CHECK only admits more.

CREATE TABLE cards_new (
  id            TEXT PRIMARY KEY,
  account_id    TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  day           TEXT NOT NULL,                     -- 'YYYY-MM-DD' LOCAL journal day
  kind          TEXT NOT NULL,
  occurred_at   TEXT NOT NULL,                     -- ISO-8601 with offset
  timeframe     TEXT,
  body          TEXT NOT NULL DEFAULT '',
  profit_minor  INTEGER,                           -- RESULT only
  loss_minor    INTEGER,                           -- RESULT only

  symbol                 TEXT REFERENCES instruments(symbol),
  direction              TEXT,                     -- 'LONG' | 'SHORT'
  entry_price_scaled     INTEGER,                  -- scaled by the instrument's price_scale
  stop_price_scaled      INTEGER,
  target_price_scaled    INTEGER,
  volume_lots_hundredths INTEGER,                  -- 1 = 0.01 lot
  risk_input_mode        TEXT,                     -- 'MONEY' | 'PERCENT'
  risk_pct_bp            INTEGER,                  -- basis points; 100 = 1.00%
  balance_at_plan_minor  INTEGER,                  -- the derived balance, frozen on create

  plan_source       TEXT,
  from_plan_card_id TEXT REFERENCES cards(id) ON DELETE SET NULL,

  -- (0014) The #trade this #result settles. Many results to one trade (a partial close).
  settles_card_id   TEXT REFERENCES cards(id) ON DELETE SET NULL
  CONSTRAINT settles_only_on_a_result
  CHECK ( settles_card_id IS NULL OR kind = 'RESULT' ),

  sort_index    INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,

  deleted_at TEXT
  CHECK (
    deleted_at IS NULL OR (
      unixepoch(deleted_at) IS NOT NULL
      AND deleted_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]*'
      AND (deleted_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR deleted_at GLOB '*Z')
    )
  ),

  mt5_ticket TEXT
  CONSTRAINT mt5_ticket_is_namespaced
  CHECK ( mt5_ticket IS NULL OR (
       ( mt5_ticket GLOB 'ORDER:[1-9]*'
      OR mt5_ticket GLOB 'POSITION:[1-9]*'
      OR mt5_ticket GLOB 'DEAL:[1-9]*' )
   AND substr(mt5_ticket, instr(mt5_ticket, ':') + 1) NOT GLOB '*[^0-9]*' ) ),

  -- (0014) Widened from `kind = 'TRADE'`: a #result carries its exit deal's own figures.
  commission_minor INTEGER
  CONSTRAINT commission_only_on_a_trade
  CHECK ( commission_minor IS NULL OR kind IN ('TRADE','RESULT') ),

  swap_minor INTEGER
  CONSTRAINT swap_only_on_a_trade
  CHECK ( swap_minor IS NULL OR kind IN ('TRADE','RESULT') ),

  -- **WIDENED IN 0015** to BALANCE: a deposit carries the broker's stamp of its balance row.
  mt5_broker_time TEXT
  CONSTRAINT broker_time_only_on_a_trade
  CHECK ( mt5_broker_time IS NULL OR kind IN ('TRADE','RESULT','BALANCE') )
  CONSTRAINT broker_time_has_no_offset
  CHECK ( mt5_broker_time IS NULL OR
          mt5_broker_time GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]' ),

  -- **NEW IN 0015.** A deposit (+) or a withdrawal (−), in minor units — the BALANCE kind's only money. It moves
  -- the balance and never P/L (D-340), which is why it is not `profit_minor`/`loss_minor`.
  amount_minor INTEGER
  CONSTRAINT amount_only_on_a_balance
  CHECK ( amount_minor IS NULL OR kind = 'BALANCE' ),

  -- **CHANGED IN 0015:** 'BALANCE' added.
  CHECK (kind IN ('ANALYSIS','TRADE','RESULT','NOTE','PLAN','BALANCE')),
  CHECK (day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),

  -- **NEW IN 0015.** A balance card always says how much, and never nothing.
  CONSTRAINT balance_has_an_amount
  CHECK ( kind <> 'BALANCE' OR (amount_minor IS NOT NULL AND amount_minor <> 0) ),

  -- The IS NOT NULL tests are load-bearing — `NULL >= 0` is NULL, and a CHECK only rejects a row
  -- when it evaluates to FALSE. See ARCHITECTURE.md D-018.
  CHECK ( (kind =  'RESULT' AND profit_minor IS NOT NULL AND loss_minor IS NOT NULL
                            AND profit_minor >= 0 AND loss_minor >= 0)
       OR (kind <> 'RESULT' AND profit_minor IS NULL AND loss_minor IS NULL) ),

  CHECK ( kind IN ('ANALYSIS','TRADE','PLAN') OR timeframe IS NULL ),

  CHECK ( kind IN ('TRADE','PLAN')
       OR ( symbol IS NULL AND direction IS NULL
            AND entry_price_scaled IS NULL AND stop_price_scaled IS NULL
            AND target_price_scaled IS NULL AND volume_lots_hundredths IS NULL
            AND risk_input_mode IS NULL AND risk_pct_bp IS NULL
            AND balance_at_plan_minor IS NULL ) ),

  CHECK ( direction       IS NULL OR direction       IN ('LONG','SHORT') ),
  CHECK ( risk_input_mode IS NULL OR risk_input_mode IN ('MONEY','PERCENT') ),

  CHECK ( entry_price_scaled     IS NULL OR entry_price_scaled     > 0 ),
  CHECK ( stop_price_scaled      IS NULL OR stop_price_scaled      > 0 ),
  CHECK ( target_price_scaled    IS NULL OR target_price_scaled    > 0 ),
  CHECK ( volume_lots_hundredths IS NULL OR volume_lots_hundredths > 0 ),
  CHECK ( risk_pct_bp            IS NULL OR risk_pct_bp            >= 0 ),

  -- (0003) A scaled integer with no instrument to scale it is not a price.
  CHECK ( ( entry_price_scaled IS NULL AND stop_price_scaled IS NULL
            AND target_price_scaled IS NULL AND volume_lots_hundredths IS NULL )
       OR symbol IS NOT NULL ),

  -- The stop is on the losing side, by definition of a stop. Skipped while any of the three is
  -- NULL, so a half-filled card is not refused for being half-filled.
  CHECK ( direction IS NULL OR entry_price_scaled IS NULL OR stop_price_scaled IS NULL
       OR (direction = 'LONG'  AND stop_price_scaled < entry_price_scaled)
       OR (direction = 'SHORT' AND stop_price_scaled > entry_price_scaled) ),

  CHECK ( plan_source IS NULL
       OR (kind = 'PLAN' AND plan_source IN ('PENDING_ORDER','OPEN_POSITION')) ),

  CHECK ( from_plan_card_id IS NULL OR kind = 'TRADE' )
);

-- Every column named on both sides — never a positional `SELECT *`. `amount_minor` is not copied: it is new,
-- and NULL on every row.
INSERT INTO cards_new
  (id, account_id, day, kind, occurred_at, timeframe, body, profit_minor, loss_minor,
   symbol, direction, entry_price_scaled, stop_price_scaled, target_price_scaled,
   volume_lots_hundredths, risk_input_mode, risk_pct_bp, balance_at_plan_minor,
   plan_source, from_plan_card_id, settles_card_id, sort_index, created_at, updated_at,
   deleted_at, mt5_ticket, commission_minor, swap_minor, mt5_broker_time)
SELECT
   id, account_id, day, kind, occurred_at, timeframe, body, profit_minor, loss_minor,
   symbol, direction, entry_price_scaled, stop_price_scaled, target_price_scaled,
   volume_lots_hundredths, risk_input_mode, risk_pct_bp, balance_at_plan_minor,
   plan_source, from_plan_card_id, settles_card_id, sort_index, created_at, updated_at,
   deleted_at, mt5_ticket, commission_minor, swap_minor, mt5_broker_time
  FROM cards;

DROP TABLE cards;
ALTER TABLE cards_new RENAME TO cards;

-- Recreated, because `DROP TABLE` takes the table's indexes with it — silently. Each exactly as 0014 left it.
CREATE INDEX idx_cards_account_day ON cards(account_id, day, sort_index);
CREATE INDEX idx_cards_from_plan ON cards(from_plan_card_id);
CREATE UNIQUE INDEX idx_cards_ticket ON cards(account_id, kind, mt5_ticket)
  WHERE mt5_ticket IS NOT NULL
    AND deleted_at IS NULL;
CREATE INDEX idx_cards_settles ON cards(settles_card_id);

-- ## 2. `plan_closures` — a plan closed, with its evidence (HAMRAH_DAY_SYNC_SPEC §6)
--
-- Not a status column (D-003, PHASE2_PLAN_CARD_SPEC §9): a plan is open when no trade is recorded from it **and
-- no closure row holds it**, derived by a join. A closure is an event with evidence, in one of two kinds:
--
--   BROKER     the order the plan holds ended without filling — CANCELED, EXPIRED or REJECTED — read from the
--              broker's own order state: the order's ticket, its state, and the broker's stamp of its end.
--   WITHDRAWN  he said so himself ("I withdrew this plan"), for a plan that never became an order. No broker
--              evidence, and the schema refuses any.
--
-- One closure per plan (`UNIQUE`). `ON DELETE CASCADE`: a closure is part of its plan and means nothing without
-- it; a soft delete fires nothing, so a restored plan comes back closed as it was. That the card is a PLAN is the
-- repository's and the backup validator's rule (a CHECK cannot read another table), as `from_plan_card_id`'s is.

CREATE TABLE plan_closures (
  id          TEXT PRIMARY KEY,
  card_id     TEXT NOT NULL UNIQUE REFERENCES cards(id) ON DELETE CASCADE,

  source      TEXT NOT NULL
  CONSTRAINT closure_source_is_known
  CHECK ( source IN ('BROKER','WITHDRAWN') ),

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

  -- The instant the plan closed, with its offset: the order's end converted, or the moment he withdrew it.
  closed_at TEXT NOT NULL
  CONSTRAINT closed_at_is_an_instant
  CHECK ( unixepoch(closed_at) IS NOT NULL
      AND (closed_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR closed_at GLOB '*Z') ),

  created_at TEXT NOT NULL
  CONSTRAINT closure_created_at_is_an_instant
  CHECK ( unixepoch(created_at) IS NOT NULL
      AND (created_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR created_at GLOB '*Z') )
);

-- ## 3. `broker_clock_offsets` — every measured broker offset, with the day it was measured (owner's ruling)
--
-- The offset is measured on every read (PHASE2_MT5_FILL_SPEC §5, D-279) and was never kept, so every past deal was
-- placed with today's offset (D-343's "Known"). Alpari's clock likely moves from +03:00 to +02:00 on 2026-10-25;
-- a deal is placed with the offset valid on its own date, which needs the history. Stored on every read that
-- measured it (owner's ruling, 2026-10-08) — one row per account, broker day and offset; a repeat is ignored.
--
-- `broker_day` is the broker's calendar date of the read, so choosing an offset for a stamp is never circular.
-- `noticed_at` is when he dismissed the one-time notice that the offset changed (23B-4); null until then.
-- `ON DELETE CASCADE` with the account: a measurement of an account's broker means nothing without the account.

CREATE TABLE broker_clock_offsets (
  account_id     TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  login          INTEGER NOT NULL
  CONSTRAINT clock_login_is_an_account
  CHECK ( login > 0 ),
  broker_day     TEXT NOT NULL
  CONSTRAINT clock_broker_day_is_a_day
  CHECK ( broker_day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' ),
  -- Every real broker offset is a whole quarter of an hour, within ±14 h (`broker-clock.ts`'s own checks).
  offset_minutes INTEGER NOT NULL
  CONSTRAINT offset_is_a_quarter_hour
  CHECK ( offset_minutes % 15 = 0 AND offset_minutes BETWEEN -840 AND 840 ),
  measured_at    TEXT NOT NULL
  CONSTRAINT measured_at_is_an_instant
  CHECK ( unixepoch(measured_at) IS NOT NULL
      AND (measured_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR measured_at GLOB '*Z') ),
  noticed_at     TEXT
  CONSTRAINT noticed_at_is_an_instant
  CHECK ( noticed_at IS NULL OR ( unixepoch(noticed_at) IS NOT NULL
      AND (noticed_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR noticed_at GLOB '*Z') ) ),
  PRIMARY KEY (account_id, broker_day, offset_minutes)
);

-- ## 4. `instrument_confirmation_history` — D-307: a confirmation a fill replaced is KEPT
--
-- Since 0011 a fill may replace a MetaTrader confirmation, and `confirmed_login` is cleared — so the row stopped
-- saying which terminal's `symbol_info` had agreed. The owner's ruling (D-310, D-307's annotation): keep it as
-- history. One row per replaced confirmation: whose terminal agreed, when, and the fill that replaced it. A fill
-- changes no figure (D-272), so no figure is copied. Written by `confirmFromFill` in 23B-5.

CREATE TABLE instrument_confirmation_history (
  id              TEXT PRIMARY KEY,
  symbol          TEXT NOT NULL REFERENCES instruments(symbol),
  confirmed_login INTEGER NOT NULL
  CONSTRAINT history_login_is_an_account
  CHECK ( confirmed_login > 0 ),
  -- The instrument's `updated_at` when the MetaTrader confirmation was written.
  confirmed_at    TEXT NOT NULL
  CONSTRAINT confirmed_at_is_an_instant
  CHECK ( unixepoch(confirmed_at) IS NOT NULL
      AND (confirmed_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR confirmed_at GLOB '*Z') ),
  replaced_at     TEXT NOT NULL
  CONSTRAINT replaced_at_is_an_instant
  CHECK ( unixepoch(replaced_at) IS NOT NULL
      AND (replaced_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR replaced_at GLOB '*Z') ),
  replaced_by_fill_ticket TEXT NOT NULL
  CONSTRAINT history_fill_ticket_is_a_filled_namespace
  CHECK ( ( replaced_by_fill_ticket GLOB 'POSITION:[1-9]*'
         OR replaced_by_fill_ticket GLOB 'DEAL:[1-9]*' )
      AND substr(replaced_by_fill_ticket, instr(replaced_by_fill_ticket, ':') + 1) NOT GLOB '*[^0-9]*' )
);
