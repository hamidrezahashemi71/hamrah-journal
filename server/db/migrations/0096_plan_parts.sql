-- 0096 — PLAN-PARTS-2: one #plan, two targets, both halves from one press (owner's rulings R1–R7 of 2026-12-23 and
-- his «all yes» of 2026-12-24; the plan `specs\plans\SCAN-2_PLAN.md` revision B, Part 2, §P2 and §P9; D-1235).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. A split exit was two #plans with one entry and one stop, and S10 refuses a second plan's order on the same symbol
-- and side while the first is live — so the second half was placed by hand, with no journal order. One plan now holds both
-- halves: one entry, one stop, one expiry, two targets, and its whole volume in two parts.
--
-- WHAT, on `cards` — two columns, a #plan's alone, both or neither:
--   target2_price_scaled   the second half's target, at the instrument's scale. The first half's is `target_price_scaled`.
--                          Beyond it: above it on a LONG, below it on a SHORT — so it needs a side and a first target
--   part1_lots_hundredths  the FIRST half's lots. `volume_lots_hundredths` stays the plan's TOTAL — every reader of a
--                          plan's risk is unchanged — and the second half is the total less this, never stored (rule 2's
--                          reason). At least one hundredth on each side, so it needs a total and is less than it
--
-- NULL / NULL is a one-target plan: every row that exists, and most rows to come. Nothing is back-filled.
--
-- On `executor_orders` — two columns, both NULL on an order of a one-target plan, which is every row that exists:
--   part     1 or 2: which half of its plan this order places
--   part_of  on half 2 only: the id of half 1, of the same account and plan. The pair is what «لغو سفارش», the fill side
--            and the pyramid's numbering read; one half 2 per half 1 (the partial UNIQUE index), never itself
--
-- A CHECK cannot read another row, so two triggers that name only this table hold "of the same account and plan, and
-- itself a first half" — on insert, and on an update of the column, so a restore can put the pairs back once every row is
-- in: half 2 goes in with NEITHER column (the shape below allows no half 2 without its half 1) and both are set after
-- (0078's `replaces`, one column wider). The rule is judged when half 2 is written; no writer changes a first half's part,
-- plan or account after it. A plan destroyed for good (SET NULL, on both halves alike) fires neither.
--
-- `part_of` has no ON DELETE, as `replaces` has none: nothing deletes one order, and a half 1 deleted alone is refused
-- rather than taking half 2's row — perhaps a live order's — with it in silence. An account's delete takes both at once.
--
-- Each CHECK names NOT NULL where a comparison with NULL would be NULL, which SQLite passes. The cross-column CHECKs sit on
-- the later column of each pair (0074's and 0094's form, held by `sqlite-add-column-check.integration.test.ts`); SQLite runs
-- a CHECK on an UPDATE that names any column it reads, so a total cut below its first half, a side turned or a first target
-- cleared under a second is refused too. The app's own sentences for them come first (`shared/schemas/plan-parts.ts`, D-087).
--
-- ADDITIVE: no row moves, no table is rebuilt. No money, no balance and no image is touched. An account's delete takes its
-- orders and its cards as before; no count of its confirmation changes (rule 6). Applied to his journal only by
-- `pnpm db:migrate` (his release runs it), which takes a full image of the database first (D-261b, D-294).

ALTER TABLE cards ADD COLUMN target2_price_scaled INTEGER DEFAULT NULL
  CONSTRAINT card_target2_only_on_a_plan
  CHECK ( target2_price_scaled IS NULL OR kind = 'PLAN' )
  CONSTRAINT card_target2_is_a_price
  CHECK ( target2_price_scaled IS NULL OR (typeof(target2_price_scaled) = 'integer' AND target2_price_scaled > 0) )
  CONSTRAINT card_target2_is_beyond_the_first
  CHECK ( target2_price_scaled IS NULL OR (
        direction IS NOT NULL AND target_price_scaled IS NOT NULL
    AND ( (direction = 'LONG' AND target2_price_scaled > target_price_scaled)
       OR (direction = 'SHORT' AND target2_price_scaled < target_price_scaled) ) ) );

ALTER TABLE cards ADD COLUMN part1_lots_hundredths INTEGER DEFAULT NULL
  CONSTRAINT card_part1_lots_leave_a_second_half
  CHECK ( part1_lots_hundredths IS NULL OR (
        typeof(part1_lots_hundredths) = 'integer' AND part1_lots_hundredths >= 1
    AND volume_lots_hundredths IS NOT NULL AND part1_lots_hundredths < volume_lots_hundredths ) )
  CONSTRAINT card_parts_whole
  CHECK ( (part1_lots_hundredths IS NULL) = (target2_price_scaled IS NULL) );

ALTER TABLE executor_orders ADD COLUMN part INTEGER DEFAULT NULL
  CONSTRAINT executor_part_is_a_half
  CHECK ( part IS NULL OR (typeof(part) = 'integer' AND part IN (1, 2)) );

ALTER TABLE executor_orders ADD COLUMN part_of TEXT DEFAULT NULL REFERENCES executor_orders(id)
  CONSTRAINT executor_part_of_goes_with_the_second_half
  CHECK ( (part IS 2) = (part_of IS NOT NULL) )
  CONSTRAINT executor_part_of_another
  CHECK ( part_of IS NULL OR part_of <> id );

CREATE UNIQUE INDEX uq_executor_orders_part_of ON executor_orders (part_of) WHERE part_of IS NOT NULL;

CREATE TRIGGER executor_part_of_same_plan_on_insert
BEFORE INSERT ON executor_orders
WHEN NEW.part_of IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM executor_orders AS first
   WHERE first.id = NEW.part_of AND first.account_id = NEW.account_id AND first.plan_card_id IS NEW.plan_card_id AND first.part = 1
)
BEGIN
  SELECT RAISE(ABORT, 'executor_part_of_same_plan: a second half names the first half of its own account and plan');
END;

CREATE TRIGGER executor_part_of_same_plan_on_update
BEFORE UPDATE OF part_of ON executor_orders
WHEN NEW.part_of IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM executor_orders AS first
   WHERE first.id = NEW.part_of AND first.account_id = NEW.account_id AND first.plan_card_id IS NEW.plan_card_id AND first.part = 1
)
BEGIN
  SELECT RAISE(ABORT, 'executor_part_of_same_plan: a second half names the first half of its own account and plan');
END;
