-- 0087 — DAY-PIN-1: up to two cards «سنجاق» at the top of their day (his note #N-86QQX item 11; his rulings of 2026-11-23 14:46; D-1117).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. He wants one or two cards of a day kept in front of him while the day grows — the plan he is waiting on, the analysis it
-- came from — without moving them in the day's order. ★ is another thing ("worth keeping", any number, read by the exports).
--
-- WHAT CHANGES, AND ONLY THIS: one added column, NULL on every existing row, and one partial index, empty. No row is moved,
-- rewritten or back-filled, no table rebuilt, no trigger (0057's reason: a trigger on cards must be re-created by every later
-- rebuild of the table). Applied to his journal only by `pnpm db:migrate` (D-294), which takes the pre-migration image first.
--
--   cards.day_tack   the card's place among its day's tacked cards — 1 or 2, in the order he tacked them — or NULL (most cards).
--                    The DAY's mark, not the card's content: never a revision, never moves updated_at (★'s rule, 0036), and
--                    cleared when the card moves to another day. No kind CHECK: any kind may be tacked.
--
-- "At most two a day" is held HERE, not only by the route: a UNIQUE partial index over the rows not in the bin, the precedent of
-- idx_cards_ticket (0057). account_id and day are NOT NULL and the predicate leaves NULL places out, so UNIQUE holds at most two
-- tacked cards an account's day. A card in the bin keeps its value but holds no place — its place is free at once; a restore takes
-- a place back while one is free and comes back untacked only when two cards hold both (the repository, in the restore's own
-- transaction). Every read of "the places held" uses this index's own predicate, never the page's visibility: a #live whose trade
-- is in the bin is on no page and still holds its place here — until a tack or a restore that finds both held needs it.
--
-- A later rebuild of `cards` must carry this column's CHECK and re-create idx_cards_day_tack: DROP TABLE takes a table's indexes
-- silently (migrate.integration.test.ts's exact index list catches a forgotten one).

ALTER TABLE cards ADD COLUMN day_tack INTEGER DEFAULT NULL
  CONSTRAINT card_day_tack_is_a_place
  CHECK ( day_tack IS NULL OR ( typeof(day_tack) = 'integer' AND day_tack IN (1, 2) ) );

CREATE UNIQUE INDEX idx_cards_day_tack ON cards(account_id, day, day_tack)
  WHERE day_tack IS NOT NULL
    AND deleted_at IS NULL;
