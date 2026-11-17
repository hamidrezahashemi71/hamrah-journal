-- 0074 — his conditions for cancelling an executor's pending order, and each end's cause and moment (UX-10C, item 6
-- of his brief of 2026-11-17; his rulings and plan-mode answers; D-1016, D-1017).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. In the send dialog he now sets when the order is cancelled: a time, always — it was always the expiry,
-- `expires_broker`, now his choice up to today's rule — and, optionally, a Bid level the EA watches (HamrahExecutor
-- 1.02). The ledger keeps the level and its side, how the time is kept for that symbol (his Q2: the plan card says it),
-- and for every end the moment the EA reported and, for a removal the EA made for the price, that cause. A live
-- order's conditions are never changed — he cancels and sends again (his ruling) — so each is written once, with its row.
--
-- WHAT CHANGES, AND ONLY THIS: five added columns, NULL on every existing row. No rebuild, no row changed, nothing
-- back-filled: an end before 0074 has no recorded moment (`updated_at` is the journal's read, not the EA's answer).
-- The CHECKs naming another column are the shape of 0073's, held by `sqlite-add-column-check.integration.test.ts`.
-- Numbered 0074: UX-10B, which the queue first gave this number, is not built; it takes 0075.
--
--   cancel_price  the Bid level, as the request carried it — text at the symbol's own digits (the protocol's DECIMAL:
--                 digits, at most one dot, never first or last), above zero. NULL: no price condition
--   cancel_when   GE (cancelled when the Bid is at or above it) or LE (at or below) — fixed at the send from the Bid
--                 then. Both or neither: the pair's CHECK is on this, the second column, so the first exists when it runs
--   expiry_kind   how the time is kept for the symbol, as EA 1.02 reported it at the send: SPECIFIED (the broker's own,
--                 with everything of his closed), DAY (the EA's, the broker's day end the backstop), GTC (the EA's alone).
--                 NULL: not known — an EA before 1.02, a stale report, a symbol it did not list, or a row before 0074
--   ended_broker  the EA's `at_broker` on the answer that ended the order, verbatim — the broker's wall clock, the shape
--                 of `expires_broker` (data-integrity-reviewer, M6). Never on a live row (SENT, PLACED)
--   ended_cause   PRICE: the EA removed it because the Bid reached `cancel_price`. Only on a REMOVED row with a level
--                 and its moment
--
-- Applied to his journal only by `pnpm db:migrate` (his release runs it), which takes a full image of the database
-- first (D-261b, D-294).

ALTER TABLE executor_orders ADD COLUMN cancel_price TEXT DEFAULT NULL
  CONSTRAINT executor_cancel_price_is_a_decimal
  CHECK ( cancel_price IS NULL OR (typeof(cancel_price) = 'text' AND cancel_price GLOB '[0-9]*' AND cancel_price NOT GLOB '*[^0-9.]*'
          AND cancel_price NOT GLOB '*.*.*' AND cancel_price NOT GLOB '*.' AND cancel_price GLOB '*[1-9]*') );

ALTER TABLE executor_orders ADD COLUMN cancel_when TEXT DEFAULT NULL
  CONSTRAINT executor_cancel_when_is_known
  CHECK ( cancel_when IS NULL OR cancel_when IN ('GE', 'LE') )
  CONSTRAINT executor_cancel_price_and_when_together
  CHECK ( (cancel_price IS NULL) = (cancel_when IS NULL) );

ALTER TABLE executor_orders ADD COLUMN expiry_kind TEXT DEFAULT NULL
  CONSTRAINT executor_expiry_kind_is_known
  CHECK ( expiry_kind IS NULL OR expiry_kind IN ('SPECIFIED', 'DAY', 'GTC') );

ALTER TABLE executor_orders ADD COLUMN ended_broker TEXT DEFAULT NULL
  CONSTRAINT executor_ended_is_broker_wall_time
  CHECK ( ended_broker IS NULL OR ended_broker GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]' )
  CONSTRAINT executor_ended_only_at_an_end
  CHECK ( ended_broker IS NULL OR status NOT IN ('SENT', 'PLACED') );

ALTER TABLE executor_orders ADD COLUMN ended_cause TEXT DEFAULT NULL
  CONSTRAINT executor_ended_cause_is_a_price_removal
  CHECK ( ended_cause IS NULL OR (ended_cause = 'PRICE' AND status = 'REMOVED' AND cancel_price IS NOT NULL AND ended_broker IS NOT NULL) );
