-- 0014 — a #result may carry its broker's figures, and may say which #trade it settles (day 23B-1c).
--
-- Migrations are APPEND-ONLY. Never edit this file once it has run anywhere; add a new
-- numbered file instead.
--
-- ## Why a rebuild
--
-- 0012 wrote its three kind-conditional CHECKs as `kind = 'TRADE'` on `scope-warden`'s binding ruling,
-- and recorded the cost: SQLite cannot ALTER a CHECK, so letting a `#result` carry the exit deal's own
-- commission, swap and broker stamp means rebuilding `cards`. `PHASE5_BEFORE_MT5_SPEC.md` §8 asked that
-- the one rebuild carry every CHECK change foreseeable at the time. Two are foreseeable now:
--
--   1. `commission_only_on_a_trade`, `swap_only_on_a_trade`, `broker_time_only_on_a_trade` widen to
--      TRADE or RESULT. **The names stay**, though they now say less than the rule: a test or a
--      refusal that names a constraint keeps naming the same one, and renaming a constraint is a
--      change nobody reading a refusal could see.
--   2. `settles_card_id` — the result→trade link that §8 names as the rebuild's one customer (Net R).
--
-- The `mt5_ticket` kind CHECK D-230 foresaw is NOT here: `scope-warden` cut it (D-310).
--
-- ## The link, and why it is a second column
--
-- `settles_card_id TEXT REFERENCES cards(id) ON DELETE SET NULL`, only on a RESULT, **many-to-one**: a
-- partial close is two `#result` cards, one per closing deal (`PHASE2_MT5_FILL_SPEC.md` §7.3), and both
-- reach the one `#trade` whose initial risk prices them.
--
-- Not `from_plan_card_id` relaxed to RESULT: a `#trade` would then be both linked to and linking through
-- one column, `listOpenPlans` would start offering trades, and the name would be wrong.
--
-- `SET NULL`, not `CASCADE`: a soft delete fires neither, and a permanent delete of a trade must never
-- take the results with it — a result carries money, and a cascade would move the balance silently.
-- It mirrors `from_plan_card_id`.
--
-- ## What this copies, and how
--
-- 0003's template: `cards_new`, every column named on both sides of the copy, `DROP`, `RENAME`, every
-- index recreated. Never `cards` → `cards_old`: `card_images` references `cards` by name, and a rename
-- of the live table would carry that reference with it. No PRAGMA here — the runner turns the foreign
-- keys off outside the transaction and runs `foreign_key_check` inside it (`migrate.ts`).
--
-- Every other CHECK is carried **verbatim** from the table as 0013 left it — read out of a journal
-- migrated through 0013 (`sqlite_master`), not reassembled from thirteen files — including 0007's
-- unnamed `deleted_at` CHECK and the comments 0003 wrote inside its DDL.
--
-- Every existing row passes: no row can hold a cost or a stamp on a kind other than TRADE (0012's
-- CHECKs), and `settles_card_id` is new, so NULL everywhere. `pnpm db:check-rb` (D-329) was run by the
-- owner on his journal before this file shipped; it found no result netted by hand.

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

  -- **NEW IN 0014.** The #trade this #result settles. Many results to one trade (a partial close).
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

  -- **WIDENED IN 0014** from `kind = 'TRADE'`: a #result carries its exit deal's own figures.
  commission_minor INTEGER
  CONSTRAINT commission_only_on_a_trade
  CHECK ( commission_minor IS NULL OR kind IN ('TRADE','RESULT') ),

  swap_minor INTEGER
  CONSTRAINT swap_only_on_a_trade
  CHECK ( swap_minor IS NULL OR kind IN ('TRADE','RESULT') ),

  mt5_broker_time TEXT
  CONSTRAINT broker_time_only_on_a_trade
  CHECK ( mt5_broker_time IS NULL OR kind IN ('TRADE','RESULT') )
  CONSTRAINT broker_time_has_no_offset
  CHECK ( mt5_broker_time IS NULL OR
          mt5_broker_time GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]' ),

  CHECK (kind IN ('ANALYSIS','TRADE','RESULT','NOTE','PLAN')),
  CHECK (day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),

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

-- Every column named on both sides — never a positional `SELECT *`, which would keep working here and
-- silently stop being checked. `settles_card_id` is not copied: it is new, and NULL on every row.
INSERT INTO cards_new
  (id, account_id, day, kind, occurred_at, timeframe, body, profit_minor, loss_minor,
   symbol, direction, entry_price_scaled, stop_price_scaled, target_price_scaled,
   volume_lots_hundredths, risk_input_mode, risk_pct_bp, balance_at_plan_minor,
   plan_source, from_plan_card_id, sort_index, created_at, updated_at,
   deleted_at, mt5_ticket, commission_minor, swap_minor, mt5_broker_time)
SELECT
   id, account_id, day, kind, occurred_at, timeframe, body, profit_minor, loss_minor,
   symbol, direction, entry_price_scaled, stop_price_scaled, target_price_scaled,
   volume_lots_hundredths, risk_input_mode, risk_pct_bp, balance_at_plan_minor,
   plan_source, from_plan_card_id, sort_index, created_at, updated_at,
   deleted_at, mt5_ticket, commission_minor, swap_minor, mt5_broker_time
  FROM cards;

DROP TABLE cards;
ALTER TABLE cards_new RENAME TO cards;

-- Recreated, because `DROP TABLE` takes the table's indexes with it — silently. Each exactly as before.
CREATE INDEX idx_cards_account_day ON cards(account_id, day, sort_index);
CREATE INDEX idx_cards_from_plan ON cards(from_plan_card_id);
CREATE UNIQUE INDEX idx_cards_ticket ON cards(account_id, kind, mt5_ticket)
  WHERE mt5_ticket IS NOT NULL
    AND deleted_at IS NULL;

-- **NEW IN 0014.** A trade's results are found by it, and `ON DELETE SET NULL` scans it.
CREATE INDEX idx_cards_settles ON cards(settles_card_id);
