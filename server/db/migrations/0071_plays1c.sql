-- 0071 — a risk typed afterwards, for a closed #trade with no R (PLAYS-1C; the owner's PLAY-1A Q1 and PLAYS-1B Q2–Q4 of
-- 2026-11-13, and his plan-mode rulings of 2026-11-14; D-1001, D-1002).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. R is measured against the stop when set and nothing else (D-375). A trade with none — no stop when set, a stop
-- seen only later, or no definition of the symbol to turn the stop into money — has no R, and «آمار» counts it as «R
-- نامعلوم», never 0. His ruling: he may type that trade's risk in money, ONCE — final after a 15-second undo — stored
-- with the moment he typed it and kept apart from every R a recorded stop gives (the trade's own R, the expectancy, the
-- per-play rows, the rolling and daily R, `v_days.r_sum` never read it; `typed-risk-apart.test.ts`).
--
-- WHAT CHANGES, AND ONLY THIS: two added columns, NULL on every existing row, and one trigger. Added columns, so no
-- rebuild (D-227, D-232); the CHECKs naming `kind` and another column are the shape of 0043's, 0068's and 0069's, held
-- by `sqlite-add-column-check.integration.test.ts`.
--
--   cards.risk_typed_minor  the risk he typed, in the account's minor units: an integer above 0, on a #trade only. Its
--                           one writer is `server/repository/card-risk-typed.ts`, into a blank, and only while the
--                           trade is closed and has no recorded R; the create, the patch and the repository's UPDATE
--                           leave it out (`NEVER_UPDATED`). A stop the sync records afterwards wins: the trade then has
--                           its R, and this stays as what he typed. Watched by the card's history (one line a press).
--   cards.risk_typed_at     the moment he typed it, an instant with an offset (0054's form, `IsoInstantSchema`'s twin;
--                           written with his own, `nowIsoWithOffset`, to the whole second).
--                           Present exactly when the amount is. Not watched by the history: the amount's line is the
--                           press's one line (his Q2).
--   risk_typed_is_final     refuses an amount, or its moment, changed to another value once written. CLEARING BOTH —
--                           the 15-second undo — is the one change it lets through: by his ruling of 2026-11-14 (Q1)
--                           the window is the app's, refused by the writer after 15 s shown + 5 s grace on the injected
--                           clock (the grace also covers the moment's truncation to the second); this schema has no
--                           clock of its own. A restore inserts, so it never meets the trigger.
--   (A CHECK passes when its expression is NULL, so the pair compares with `=` on two IS NULLs.)
--
-- A LATER REBUILD OF `cards` must carry these two columns with their CHECKs AND recreate `risk_typed_is_final` — with
-- 0067's `card_ref_is_written_once` and 0068's `trigger_required_is_written_once`: a rebuild drops a table's triggers.
--
-- Applied to his journal only by `pnpm db:migrate` (his release runs it), which takes a full image of the database
-- first (D-261b, D-294).

ALTER TABLE cards ADD COLUMN risk_typed_minor INTEGER DEFAULT NULL
  CONSTRAINT risk_typed_is_money
  CHECK ( risk_typed_minor IS NULL OR (typeof(risk_typed_minor) = 'integer' AND risk_typed_minor > 0) )
  CONSTRAINT risk_typed_only_on_a_trade
  CHECK ( risk_typed_minor IS NULL OR kind = 'TRADE' );

ALTER TABLE cards ADD COLUMN risk_typed_at TEXT DEFAULT NULL
  CONSTRAINT risk_typed_at_goes_with_its_amount
  CHECK ( (risk_typed_at IS NULL) = (risk_typed_minor IS NULL) )
  CONSTRAINT risk_typed_at_is_an_instant
  CHECK ( risk_typed_at IS NULL OR (unixepoch(risk_typed_at) IS NOT NULL AND (risk_typed_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR risk_typed_at GLOB '*Z')) );

CREATE TRIGGER risk_typed_is_final
BEFORE UPDATE OF risk_typed_minor, risk_typed_at ON cards
WHEN OLD.risk_typed_minor IS NOT NULL AND NEW.risk_typed_minor IS NOT NULL
  AND (NEW.risk_typed_minor IS NOT OLD.risk_typed_minor OR NEW.risk_typed_at IS NOT OLD.risk_typed_at)
BEGIN
  SELECT RAISE(ABORT, 'cards.risk_typed_minor is final once typed: only its undo clears it (D-1002)');
END;
