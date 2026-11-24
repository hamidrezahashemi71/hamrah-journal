-- 0083 — a refused cancel keeps MetaTrader's code, so the card says why (EXEC-CANCEL-1; the owner's note #N-86QQX item 1;
-- his rulings of 2026-11-23 14:34 and 18:10 — Q1 = B; D-1088).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. On 2026-11-23 12:26 his «لغو سفارش» was refused with retcode 10031 — the terminal had no connection to the
-- broker's server — and the card said «بروکر نپذیرفت» (the broker refused), which was not true: `markCancelRefused` kept
-- only the refusal's name, SEND_FAILED, and dropped the code. A send's refusal keeps its code (`retcode`, 0044); a
-- cancel's never did.
--
-- WHAT CHANGES, AND ONLY THIS: one added column, NULL on every existing row. Added, so no rebuild (D-227, D-232); the
-- CHECK naming another column is the shape of 0073's (`sqlite-add-column-check.integration.test.ts`), the integer test
-- 0044's (`typeof(...) = 'integer'`). `IS`, not `=`: with no refusal `cancel_refusal = 'SEND_FAILED'` is NULL, and a CHECK
-- that is NULL passes — a code could then sit on a row with no refusal, or no cancel (data-integrity-reviewer, BLOCKER).
--
--   executor_orders.cancel_retcode  the retcode the EA reported with a SEND_FAILED refusal of the row's cancel, from 1 to
--                                   2147483647. Written once, with the refusal, by `markCancelRefused` — NULL when the
--                                   EA's code is missing or out of range, so a strange code never stops the refusal itself
--                                   from being recorded. Cleared with the refusal when his second «لغو سفارش» puts a new
--                                   cancel in the spent one's place (`replaceSpentCancel`, D-1087). NULL for every refusal
--                                   read before 0083: its code was never kept, and a migration reads no file — nothing is
--                                   back-filled.
--
-- No new table, no trigger, no index; an account's delete and its counts are unchanged.
--
-- Applied to his journal only by `pnpm db:migrate` (his release runs it), which takes a full image of the database
-- first (D-261b, D-294).

ALTER TABLE executor_orders ADD COLUMN cancel_retcode INTEGER DEFAULT NULL
  CONSTRAINT executor_cancel_retcode_explains_a_send_failure
  CHECK ( cancel_retcode IS NULL OR (typeof(cancel_retcode) = 'integer' AND cancel_refusal IS 'SEND_FAILED'
          AND cancel_retcode BETWEEN 1 AND 2147483647) );
