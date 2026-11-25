-- 0085 — EXEC-CANCEL-2: the journal tries its own refused cancel again, a few times, spaced — and keeps which try the
-- row's cancel is, so the count holds across a restart and the card can say it (the owner's acceptance of 2026-11-23 18:10;
-- his answers of 2026-11-24 15:10 — Q1 = A: four tries in all; D-1100).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY A COLUMN, NOT THE PASS'S MEMORY. A count kept in memory starts again after a sign-in or a release: a refused row would
-- read as try 1 again — up to four more files, and a second "gave up" window about the same order. And the page must know
-- which try a refused journal cancel is, for its line and its toast. The try's moment is already the row's (`cancel_at`).
--
-- WHAT CHANGES, AND ONLY THIS: one added column, NULL on every existing row — no row is moved or rewritten, nothing is
-- back-filled. Added, so no rebuild (D-227, D-232); a CHECK naming other columns is the shape of 0073's and 0083's
-- (`sqlite-add-column-check.integration.test.ts`), the integer test 0044's (`typeof(...) = 'integer'`). The column's INTEGER
-- affinity stores '2' and 2.0 as the integer 2 before the CHECK runs; 2.5 stays a real and is refused. No branch of the
-- CHECK can come out NULL with a try set: `cancel_reason IS NOT NULL` is false before `cancel_reason <> 'OWNER'` is read.
--
--   executor_orders.cancel_try  which of the journal's own tries the row's cancel is, from the second on: 2 to 4
--                               (CANCEL_TRIES = 4, the owner's Q1 — a unit guard holds the two equal). NULL: the first cancel
--                               its writer made — his press, or the journal's first — and every cancel written before 0085.
--                               Written with the cancel by the journal's retry swap (`takeForJournal`), never by another
--                               writer; NULL again when his press takes the row's place (`replaceSpentCancel`). Never on his
--                               own cancel, never without a cancel and its moment.
--
-- No new table, no trigger, no index (the pass reads live rows only); an account's delete and its counts are unchanged.
--
-- Applied to his journal only by `pnpm db:migrate` (his release runs it), which takes a full image of the database
-- first (D-261b, D-294).

ALTER TABLE executor_orders ADD COLUMN cancel_try INTEGER DEFAULT NULL
  CONSTRAINT executor_cancel_try_is_the_journals_retry
  CHECK ( cancel_try IS NULL OR (typeof(cancel_try) = 'integer' AND cancel_try BETWEEN 2 AND 4
          AND cancel_id IS NOT NULL AND cancel_at IS NOT NULL AND cancel_reason IS NOT NULL AND cancel_reason <> 'OWNER') );
