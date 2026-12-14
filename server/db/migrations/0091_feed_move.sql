-- 0091 — FEED-MOVE-1: a card he moved to another place in its day's list (his note #N-K382R item 1; his rulings of 2026-11-30 13:40;
-- D-1179).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. A card he writes after the fact stands at the time he typed, and two cards of one minute stand in the order he wrote them. He
-- wants to put his own #analysis, #plan or #note between two others by hand — without a false time on it.
--
-- WHAT CHANGES, AND ONLY THIS: two added columns, NULL on every existing row. No row is moved, rewritten or back-filled, no table
-- rebuilt, no index, no trigger (0057's reason: a trigger on cards must be re-created by every later rebuild of the table). Applied to
-- his journal only by `pnpm db:migrate` (D-294), which takes the pre-migration image first.
--
--   WHERE HE MOVED IT, NEVER WHEN IT HAPPENED. The day is read by (instant, sort_index, id). A moved card is read at
--   (moved_to_at, moved_to_index, id) instead, in the list and the read screen alone; occurred_at, sort_index and every reader of
--   time — the balance, the day's loss, the exports, the statistics — are untouched. NULL, NULL: never moved, or back at its time.
--
--   cards.moved_to_at      the instant it stands at: the older neighbour's own (the newer one's at the start of the day), in UTC as
--                          missed_at (0043) and in ONE spelling, `2026-11-30T09:46:00.000Z` — whatever offset that neighbour's time
--                          was written with. The CHECK holds the spelling itself, so an impossible date cannot stand here either —
--                          nor a 24th hour, which strftime echoes back on the first 28 days of a month.
--   cards.moved_to_index   REAL, strictly between two positions at that instant: NEVER AN INTEGER (sort_index's own — a tie would let
--                          the id decide), never one another card of the day holds there. Neither money nor a price. A sanity bound;
--                          an infinity is refused. The first REAL in this schema.
--
-- Both or neither; only on the kinds he writes (the registry's `moves`, held equal by a test). A #trade, a #result, a #live and a
-- #balance can hold no place, so a move can never take one past another. Cleared by his own change of the card's time or day
-- (updateCard), by nothing else. Structure, not an edit: no revision, updated_at unmoved (★'s rule, 0036; the attachment's, 0057).
-- A card in the bin keeps its place, and so does one drawn under another.
--
-- A later rebuild of `cards` must carry both columns and their four CHECKs (migrate-feed-move.integration.test.ts asks each by name
-- on the latest schema). A later kind that moves needs the last CHECK widened — a rebuild; one that does not, nothing.

ALTER TABLE cards ADD COLUMN moved_to_index REAL DEFAULT NULL
  CONSTRAINT card_moved_to_index_is_between_places
  CHECK ( moved_to_index IS NULL OR ( typeof(moved_to_index) = 'real' AND moved_to_index > -1e9 AND moved_to_index < 1e9
    AND moved_to_index <> CAST(moved_to_index AS INTEGER) ) );

ALTER TABLE cards ADD COLUMN moved_to_at TEXT DEFAULT NULL
  CONSTRAINT card_moved_to_at_is_utc
  CHECK ( moved_to_at IS NULL OR ( moved_to_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]Z'
    AND strftime('%Y-%m-%dT%H:%M:%fZ', moved_to_at) IS moved_to_at AND moved_to_at NOT GLOB '*T24*' ) )
  CONSTRAINT card_moved_to_is_whole
  CHECK ( (moved_to_at IS NULL) = (moved_to_index IS NULL) )
  CONSTRAINT card_moved_only_where_he_writes
  CHECK ( moved_to_at IS NULL OR kind IN ('ANALYSIS', 'PLAN', 'NOTE') );
