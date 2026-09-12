-- 0002_plan_and_instruments — the room phase 2 needs, made in one rebuild.
--
-- Migrations are APPEND-ONLY. Never edit this file once it has run anywhere; add a new
-- numbered file instead.
--
-- ## Why this rebuilds `cards` rather than ALTERing it
--
-- SQLite cannot ALTER a CHECK constraint. Two of the changes below are CHECK changes — `kind`
-- has to admit 'PLAN', and `plan_source` carries a kind-conditional CHECK — so the whole table
-- has to be rebuilt. That is why everything foreseeable goes in at once: the next kind-conditional
-- column would need this same rebuild again, and this rebuild is the one that can delete data.
--
-- ## The hazard, and where the defence lives
--
-- `DROP TABLE cards` under `PRAGMA foreign_keys = ON` performs an implicit `DELETE FROM` first,
-- which fires `card_images.card_id … ON DELETE CASCADE`: every image row gone, every file on disk
-- orphaned, in a migration that reports success.
--
-- **This file cannot defend itself.** `PRAGMA foreign_keys` is a no-op inside a transaction and
-- the runner wraps every migration in one, so a `PRAGMA foreign_keys = OFF` written here would
-- look like it worked and would do nothing. The defence is in `server/db/migrate.ts` — the pragma
-- outside the transaction, asserted to have taken effect, `PRAGMA foreign_key_check` inside it
-- before COMMIT, and the previous setting restored in a `finally`. See the note above `migrate()`,
-- and `migrate-rebuild.integration.test.ts`, which proves it against a stub rebuild.
--
-- The order below is also not negotiable: create `cards_new`, copy, `DROP TABLE cards`, rename.
-- Never `ALTER TABLE cards RENAME TO cards_old` — modern SQLite rewrites foreign-key clauses in
-- OTHER tables when a table is renamed, so `card_images` would be left pointing at `cards_old`.
-- That corruption is silent too, and unlike the cascade it is permanent.

-- ---------------------------------------------------------------------------------------------
-- instruments — a small table, not an engine (PHASE2_PLAN_CARD_SPEC.md §4, §15)
-- ---------------------------------------------------------------------------------------------
--
-- Created BEFORE the rebuild, because `cards.symbol` references it and `PRAGMA foreign_key_check`
-- runs over the whole database before this migration commits.
--
-- `value_per_unit_minor` is account-currency minor units per **1.00 price unit** per **1.00 lot**
-- — deliberately never "per pip". Alpari calls a gold pip 0.01 while much of the industry says
-- 0.10; defining the constant per price unit removes that argument entirely, and the word does not
-- appear in this schema.
--
-- `value_source` is here for a conflict that has not happened yet: these figures are destined to
-- come from MT5's `symbol_info`, and when that lands, a row a human corrected and a row the
-- terminal supplied are different evidence. A sync must not silently overwrite a deliberate manual
-- correction. Recording the source costs a column now; discovering the conflict later costs a
-- debugging session.

CREATE TABLE instruments (
  symbol               TEXT PRIMARY KEY,
  price_scale          INTEGER NOT NULL,   -- 100 for XAUUSD, 100000 for a 5-decimal pair
  value_per_unit_minor INTEGER NOT NULL,   -- minor units per 1.00 price unit per 1.00 lot
  lot_step             INTEGER NOT NULL,   -- hundredths of a lot: 1 = 0.01
  min_lot              INTEGER NOT NULL,   -- hundredths of a lot
  value_source         TEXT NOT NULL DEFAULT 'SEEDED',
  created_at           TEXT NOT NULL,      -- ISO-8601 with offset
  updated_at           TEXT NOT NULL,

  CHECK (value_source IN ('SEEDED','MANUAL','MT5')),
  -- Every one of these is a divisor or a multiplier in the position-size calculation. A zero or a
  -- negative would not be a wrong number on screen; it would be a division by zero or a lot size
  -- with the sign flipped, on the field that decides how much money is at risk.
  CHECK (price_scale > 0),
  CHECK (value_per_unit_minor > 0),
  CHECK (lot_step > 0),
  CHECK (min_lot > 0)
);

-- One row, which is his entire trading universe today (Part 2 §10). §4 lists three; Part 2
-- supersedes it — the table exists so a second symbol is a row rather than a migration.
--
-- Verified against a real fill of his: 0.02 lot XAUUSD, 4394.12 -> 4389.41, profit $9.42.
-- 4.71 x 0.02 x 100 = 9.42, and in this table's integers
-- 471 x 2 x 10000 / (100 x 100) = 942 minor units. See `shared/risk.ts`.
--
-- The timestamp is a fixed instant rather than `datetime('now')`: it records when the figure was
-- seeded, it is identical on every machine, and `datetime('now')` would carry no UTC offset —
-- which every other instant column in this schema requires.
INSERT INTO instruments
  (symbol, price_scale, value_per_unit_minor, lot_step, min_lot, value_source, created_at, updated_at)
VALUES
  ('XAUUSD', 100, 10000, 1, 1, 'SEEDED', '2026-09-12T00:00:00+03:30', '2026-09-12T00:00:00+03:30');

-- ---------------------------------------------------------------------------------------------
-- cards — rebuilt
-- ---------------------------------------------------------------------------------------------
--
-- Every new column is NULLABLE, and that is correctness rather than convenience: the cards already
-- in the journal get NULL for all of them in the copy below, and a NOT NULL column would make this
-- migration impossible to apply to a database that has anything in it.

CREATE TABLE cards_new (
  id            TEXT PRIMARY KEY,
  account_id    TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  day           TEXT NOT NULL,                     -- 'YYYY-MM-DD' LOCAL journal day
  kind          TEXT NOT NULL,
  occurred_at   TEXT NOT NULL,                     -- ISO-8601 with offset; auto on create, editable
  timeframe     TEXT,                              -- 'M1','M5','M15','M45','H1','H4','D1','W1'
  body          TEXT NOT NULL DEFAULT '',
  profit_minor  INTEGER,                           -- RESULT only
  loss_minor    INTEGER,                           -- RESULT only

  -- The position: identical columns on TRADE and PLAN, intended on one and actual on the other.
  -- That symmetry is what makes "did I do what I said I would?" answerable later, so it must not
  -- drift between the two kinds (Part 2 §10).
  --
  -- Prices are INTEGERS SCALED BY THE INSTRUMENT, never floats and never a fixed scale: gold
  -- trades at 4394.12 and EURUSD at 1.16752 (§3). `_scaled` is in the name for the same reason
  -- `_minor` is, and the float guard test looks at both.
  symbol                 TEXT REFERENCES instruments(symbol),
  direction              TEXT,                     -- 'LONG' | 'SHORT'
  entry_price_scaled     INTEGER,
  stop_price_scaled      INTEGER,
  target_price_scaled    INTEGER,
  volume_lots_hundredths INTEGER,                  -- 1 = 0.01 lot
  risk_input_mode        TEXT,                     -- 'MONEY' | 'PERCENT' — which one he last typed
  risk_pct_bp            INTEGER,                  -- basis points; 100 = 1.00%

  -- The derived balance AT THE MOMENT THE CARD WAS SAVED (Part 3 §14). Risk percent and risk money
  -- derive from this, never from the live balance: a plan made at $10,000 with 1% risk would
  -- otherwise report 0.83% once the account reached $12,000 — a figure that was never true and
  -- that nobody chose.
  --
  -- This is NOT a departure from D-003. D-003 forbids caching a value that is a function of
  -- current state; this stores an INPUT that was current then and is not current now. Unsigned is
  -- deliberately not enforced: a prop account can be taken below zero, and refusing to save the
  -- card that did it would be the wrong answer.
  balance_at_plan_minor  INTEGER,

  -- Where a plan came from. NULL means hand-written, which is every plan today.
  -- Not built in this session — the column is here because its CHECK is kind-conditional, and a
  -- kind-conditional CHECK cannot be added by ALTER, so deferring it would cost a second full
  -- rebuild of this table. That second rebuild is this same cascade hazard, run again.
  plan_source       TEXT,

  -- A trade may point back at the plan it was taken from. ON DELETE SET NULL, never CASCADE:
  -- deleting a plan must not take the executed trade with it (Part 2 §9). The plan is also never
  -- mutated into the trade — if it were, the intended numbers would be gone and the only question
  -- worth asking would be unanswerable forever.
  from_plan_card_id TEXT REFERENCES cards(id) ON DELETE SET NULL,

  sort_index    INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,

  -- Widened for the fifth kind. This is the CHECK that forced the whole rebuild.
  CHECK (kind IN ('ANALYSIS','TRADE','RESULT','NOTE','PLAN')),
  CHECK (day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),

  -- The IS NOT NULL tests are load-bearing: a CHECK only rejects a row when it evaluates to
  -- FALSE, and `NULL >= 0` is NULL, so a RESULT card with NULL money columns was accepted before
  -- they were added. See ARCHITECTURE.md D-018. Carried over unchanged.
  CHECK ( (kind =  'RESULT' AND profit_minor IS NOT NULL AND loss_minor IS NOT NULL
                            AND profit_minor >= 0 AND loss_minor >= 0)
       OR (kind <> 'RESULT' AND profit_minor IS NULL AND loss_minor IS NULL) ),

  -- Widened: a plan card carries a timeframe, asked for by the owner explicitly.
  CHECK ( kind IN ('ANALYSIS','TRADE','PLAN') OR timeframe IS NULL ),

  -- The position columns belong to the two kinds that hold a position, and to nothing else —
  -- the same shape as the timeframe and money rules above, and the DDL half of what
  -- `shared/schemas/card.ts` reads off the registry (D-015).
  CHECK ( kind IN ('TRADE','PLAN')
       OR ( symbol IS NULL AND direction IS NULL
            AND entry_price_scaled IS NULL AND stop_price_scaled IS NULL
            AND target_price_scaled IS NULL AND volume_lots_hundredths IS NULL
            AND risk_input_mode IS NULL AND risk_pct_bp IS NULL
            AND balance_at_plan_minor IS NULL ) ),

  CHECK ( direction       IS NULL OR direction       IN ('LONG','SHORT') ),
  CHECK ( risk_input_mode IS NULL OR risk_input_mode IN ('MONEY','PERCENT') ),

  -- A price is a position on a chart and there is no such thing as a negative one; a volume of
  -- zero is not a trade. Each is a multiplier or a divisor in the position-size calculation.
  CHECK ( entry_price_scaled     IS NULL OR entry_price_scaled     > 0 ),
  CHECK ( stop_price_scaled      IS NULL OR stop_price_scaled      > 0 ),
  CHECK ( target_price_scaled    IS NULL OR target_price_scaled    > 0 ),
  CHECK ( volume_lots_hundredths IS NULL OR volume_lots_hundredths > 0 ),
  CHECK ( risk_pct_bp            IS NULL OR risk_pct_bp            >= 0 ),

  -- **The stop is on the losing side, by definition of a stop.** A long stopped out above its
  -- entry is not a wide stop or an unusual trade — it is two numbers the wrong way round, and
  -- every figure derived from them (the lot size, the money at risk, the R:R) is then confidently
  -- wrong. ARCHITECTURE.md D-082 recorded that this is refused "loudly at the schema"; nothing
  -- implemented it, because until now there was no schema to refuse it in. Skipped entirely while
  -- any of the three is NULL, so a half-filled card is not refused for being half-filled.
  CHECK ( direction IS NULL OR entry_price_scaled IS NULL OR stop_price_scaled IS NULL
       OR (direction = 'LONG'  AND stop_price_scaled < entry_price_scaled)
       OR (direction = 'SHORT' AND stop_price_scaled > entry_price_scaled) ),

  -- NULL means hand-written. Only a plan can have been read off a terminal, because a plan is the
  -- only card written before the fact.
  CHECK ( plan_source IS NULL
       OR (kind = 'PLAN' AND plan_source IN ('PENDING_ORDER','OPEN_POSITION')) ),

  -- Only a trade came from a plan.
  CHECK ( from_plan_card_id IS NULL OR kind = 'TRADE' )
);

-- The copy. Columns named explicitly on both sides rather than `SELECT *`: the new columns must
-- take their NULL default, and a positional copy is the kind of thing that keeps working while
-- quietly putting a value in the wrong column the next time this table is rebuilt.
INSERT INTO cards_new
  (id, account_id, day, kind, occurred_at, timeframe, body,
   profit_minor, loss_minor, sort_index, created_at, updated_at)
SELECT
   id, account_id, day, kind, occurred_at, timeframe, body,
   profit_minor, loss_minor, sort_index, created_at, updated_at
  FROM cards;

DROP TABLE cards;
ALTER TABLE cards_new RENAME TO cards;

-- **Recreated, because `DROP TABLE` drops the table's indexes with it** — silently, leaving a
-- database that is correct and slow with nothing anywhere to say so. The index assertion in
-- `migrate.integration.test.ts` is an exact list rather than a `toContain` precisely so that a
-- forgotten recreation is a red test on the next rebuild.
CREATE INDEX idx_cards_account_day ON cards(account_id, day, sort_index);
