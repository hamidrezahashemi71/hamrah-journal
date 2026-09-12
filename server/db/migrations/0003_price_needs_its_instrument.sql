-- 0003_price_needs_its_instrument — one CHECK that 0002 should have carried.
--
-- ## Why this is a third migration and not an edit to the second
--
-- `data-integrity-reviewer` found this gap while 0002 was still uncommitted, which would normally
-- mean fixing 0002 in place — it had never been committed and never left this machine.
--
-- It had, however, already **run**. A `pnpm dev` was live with `node --watch server/main.ts`, and
-- saving `0002_plan_and_instruments.sql` restarted the server, which migrated the real journal
-- before anyone had dry-run it. (It survived: 4 cards, 4 image rows, 0 orphans. The runner fix in
-- `migrate.ts` had already landed, which is the only reason.)
--
-- So editing 0002 would have left the live database holding a version of it that no longer exists
-- in the repo, correctable only by hand surgery on the one database in this project that must not
-- be touched. `ARCHITECTURE.md` §8's rule applies to schemas as much as to prose: **append, do not
-- rewrite.** Another rebuild costs one migration; a hand-repaired journal costs the thing the
-- whole session was about.
--
-- The rebuild itself is no longer the risk it was this morning. It is now the best-tested path in
-- the repository — `migrate-rebuild.integration.test.ts` proves it against a stub and against the
-- real migration directory with a seeded journal, and it has run cleanly over 4 image rows in the
-- live database and 96 in the e2e one.
--
-- ## What the CHECK says
--
-- **A scaled price is meaningless without the instrument that scales it.** `439412` is 4394.12 at
-- XAUUSD's scale of 100 and 4.39412 at a five-decimal pair's 100000. Stored with `symbol` NULL
-- there is nothing to resolve it against — so the number is not merely unlabelled, it has no
-- value at all, and every figure derived from it is a guess.
--
-- The volume goes in the same group for the same reason: `lot_step`, `min_lot` and
-- `value_per_unit_minor` all come from the instrument row, so a volume with no symbol cannot be
-- turned into money either. `risk_pct_bp` and `balance_at_plan_minor` stay out of it — basis
-- points and minor units describe themselves.
--
-- Nothing currently in either database violates this: every pre-0002 row has all of these NULL,
-- and nothing above the DDL can write a price yet. It lands now because a CHECK cannot be added
-- by `ALTER`, and deferring it to 11c would cost exactly the rebuild this session exists to spend
-- once.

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

  sort_index    INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,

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

  -- **NEW IN 0003.** A scaled integer with no instrument to scale it is not a price.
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

-- Every column named on both sides. This copy carries the position columns too, which 0002's did
-- not have to — a positional `SELECT *` would have kept working here and silently stopped being
-- checked, which is why neither of them uses one.
INSERT INTO cards_new
  (id, account_id, day, kind, occurred_at, timeframe, body, profit_minor, loss_minor,
   symbol, direction, entry_price_scaled, stop_price_scaled, target_price_scaled,
   volume_lots_hundredths, risk_input_mode, risk_pct_bp, balance_at_plan_minor,
   plan_source, from_plan_card_id, sort_index, created_at, updated_at)
SELECT
   id, account_id, day, kind, occurred_at, timeframe, body, profit_minor, loss_minor,
   symbol, direction, entry_price_scaled, stop_price_scaled, target_price_scaled,
   volume_lots_hundredths, risk_input_mode, risk_pct_bp, balance_at_plan_minor,
   plan_source, from_plan_card_id, sort_index, created_at, updated_at
  FROM cards;

DROP TABLE cards;
ALTER TABLE cards_new RENAME TO cards;

-- Recreated, because `DROP TABLE` takes the table's indexes with it — silently.
CREATE INDEX idx_cards_account_day ON cards(account_id, day, sort_index);
