-- 0073 — the moment a cancel was written, for a plan that may now be sent again (UX-9 item 1; the owner's ruling of
-- 2026-11-17 narrowing D-388 and D-713's M1, and his plan-mode Q3; D-1013).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. A plan may be sent again after its order was cancelled, expired or refused — at most one live order per plan,
-- none after a fill — and every send and every cancel is to be listed on the plan's card. The ledger already keeps
-- one row per send (`created_at`, its status, its refusal) and a cancel's id and reason on its row; the one thing it
-- does not keep is WHEN the cancel was written. `updated_at` is no stand-in: every later answer overwrites it.
--
-- WHAT CHANGES, AND ONLY THIS: one added column, NULL on every existing row. Added, so no rebuild (D-227, D-232); the
-- CHECK naming another column is the shape of 0043's, 0068's, 0069's and 0071's, held by
-- `sqlite-add-column-check.integration.test.ts`.
--
--   executor_orders.cancel_at  the instant the CANCEL / CANCEL_ALL file was in place and the row was marked — UTC with
--                              `Z`, like every instant of this table (0044). Written once, by `markCancelled`, in the
--                              same statement as `cancel_id` and `cancel_reason`. NULL for every cancel written before
--                              0073: its moment was never kept, and nothing is back-filled from `updated_at`.
--
-- No trigger and no uniqueness for "one live order per plan": a live order is a matter of the EA's answers, judged
-- over every row of the plan by the send (`ownOrdersOf`, `shared/executor/plan-orders.ts`), which reads and writes in
-- one synchronous step (scope-warden's cut, UX-9).
--
-- Applied to his journal only by `pnpm db:migrate` (his release runs it), which takes a full image of the database
-- first (D-261b, D-294).

ALTER TABLE executor_orders ADD COLUMN cancel_at TEXT DEFAULT NULL
  CONSTRAINT executor_cancel_at_goes_with_a_cancel
  CHECK ( cancel_at IS NULL OR cancel_id IS NOT NULL )
  CONSTRAINT executor_cancel_at_is_utc
  CHECK ( cancel_at IS NULL OR (unixepoch(cancel_at) IS NOT NULL AND cancel_at GLOB '*Z') );
