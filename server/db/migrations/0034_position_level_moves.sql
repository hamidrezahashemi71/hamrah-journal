-- 0034 — every stop and target move of a position (STOP-HIST-1; owner's brief of 2026-10-15, D-571).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. A #trade card kept the initial stop (the R basis, which never moves) and the pair at close, and nothing in
-- between: the recorder's `POSITION` lines — one per SL/TP change — were read by the live guard for R16 and then
-- forgotten. This table keeps each of them, so the card can show «4145.541 ← 4148.284 (12:31)» while the position is
-- open and after it closes, and the day's review and its export can list them.
--
-- WHAT CHANGES, AND NOTHING ELSE. One new table and its two indexes. No table is rebuilt, no row is deleted, and no
-- value a journal already holds is changed. Applied to his journal only by `pnpm db:migrate` (D-294), which takes the
-- pre-migration image first (D-261b). The rows of the days before are put in by the owner's `pnpm moves:backfill`.
--
-- ## `position_level_moves` — append-only
--
-- One row per level a recorder line changed: a line that moved only the target is one TP row. A line holds the pair
-- the position has NOW, never the one before (D-314), so there is no `from` column: the value before is the previous
-- row of the same position and level, or the #trade's initial stop/target for the first — derived, so it cannot
-- disagree with the rows around it (scope-warden, STOP-HIST-1).
--
--   position_ticket  the position, as `cards.mt5_position_ticket` names it (0023) — not the card: an open position's
--                    moves exist before its card does, and a card deleted and restored keeps them
--   broker_time      the line's own stamp on the broker's clock, NO offset, as `cards.stop_set_broker_time` (0017)
--   level            SL · TP
--   price_scale      the scale `to_scaled` is at — the instrument's when the line was read (2 digits 100, 3 digits 1000)
--   to_scaled        the level after the move; NULL when the line removed it (`0`)
--   source           RECORDER the live tick's read · BACKFILL the owner's one-time read of the files already there
--   recorded_at      when the journal stored it
--
-- **Stored once** (the brief's dedupe): position + broker_time + level + to — the same line read on every tick, and by
-- the backfill after the tick, is one row. A NULL `to` is a value here (`IFNULL`), so a removal is stored once too.
--
-- It goes with its account (ON DELETE CASCADE). The account's delete confirmation does not count it: these are readings
-- of the broker, as the clock measurements and the alerts are (D-351, D-390) — rule 6 counts what he wrote.

CREATE TABLE position_level_moves (
  id TEXT PRIMARY KEY
  CONSTRAINT level_move_id_is_an_id
  CHECK ( typeof(id) = 'text' AND length(id) = 36 ),

  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,

  position_ticket TEXT NOT NULL
  CONSTRAINT level_move_ticket_is_a_position
  CHECK ( position_ticket GLOB 'POSITION:[1-9]*' AND substr(position_ticket, 10) NOT GLOB '*[^0-9]*' AND length(position_ticket) <= 29 ),

  broker_time TEXT NOT NULL
  CONSTRAINT level_move_time_has_no_offset
  CHECK ( broker_time GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]' ),

  level TEXT NOT NULL
  CONSTRAINT level_move_is_sl_or_tp
  CHECK ( level IN ('SL', 'TP') ),

  price_scale INTEGER NOT NULL
  CONSTRAINT level_move_scale_is_a_power_of_ten
  CHECK ( price_scale IN (1, 10, 100, 1000, 10000, 100000, 1000000, 10000000, 100000000) ),

  to_scaled INTEGER
  CONSTRAINT level_move_to_is_a_price
  CHECK ( to_scaled IS NULL OR (typeof(to_scaled) = 'integer' AND to_scaled > 0) ),

  source TEXT NOT NULL
  CONSTRAINT level_move_source_is_known
  CHECK ( source IN ('RECORDER', 'BACKFILL') ),

  recorded_at TEXT NOT NULL
  CONSTRAINT level_move_recorded_at_is_an_instant
  CHECK ( unixepoch(recorded_at) IS NOT NULL AND (recorded_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR recorded_at GLOB '*Z') )
);

CREATE UNIQUE INDEX uq_level_move ON position_level_moves(account_id, position_ticket, broker_time, level, IFNULL(to_scaled, -1));

CREATE INDEX idx_level_moves_position ON position_level_moves(account_id, position_ticket, broker_time);
