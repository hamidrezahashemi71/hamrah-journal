-- 0024 — a #result's exit: the price its closing deal was filled at, and why MetaTrader says it closed
-- (session EXIT-PRICE part 1, D-383, D-458 … D-464).
--
-- Migrations are APPEND-ONLY. Never edit this file once it has run anywhere; add a new numbered file instead.
--
-- Until now no card stored an exit price: the day sync read the closing deal and dropped its `price_scaled` (D-383).
-- 0024 keeps it, with the two facts that make it mean something:
--
--   exit_price_scaled   the closing deal's price, an integer                         NULL = typed, or not read yet
--   exit_price_scale    what that integer is scaled by — the deal's own `price_scale` NULL with the price
--   exit_reason         STOP / TARGET / OTHER, from the deal's `reason`               NULL = not read, never "other"
--
-- ## Why the scale is a column, which no other price here needs (owner's ruling, 2026-10-12, D-458)
--
-- 0003's rule is that a scaled integer with no instrument to scale it is not a price, and every other price in `cards`
-- satisfies it through `symbol`. A #result has no symbol — 0014's table CHECK forces it NULL on every kind but #trade
-- and #plan, and relaxing that is a rebuild of `cards` (the cascade hazard, D-330). Borrowing the scale through
-- `settles_card_id` leaves a result whose trade was never read, or was destroyed (`ON DELETE SET NULL`), holding an
-- integer with no value. So the price carries its scale beside it, and the two are null together.
--
-- ## Why the reason is stored and the slippage is not
--
-- Slippage is the exit price against the stop or the target at close — but only when the exit WAS that stop or target,
-- and nothing else in the journal says so: the recorder's EXIT line has DEAL_SL and DEAL_TP and no reason. The deal's
-- reason is a broker fact like its price, so it is kept; the slippage is arithmetic on stored facts, so it is derived
-- on every read (`shared/exit-slippage.ts`) and stored nowhere.
--
-- None of the three is money. No balance term, P/L term or R names them (`shown-only-stops.test.ts`).
--
-- Only MetaTrader's facts fill them: the day sync and automatic recording when they create the #result, and
-- `pnpm backfill:exit-price` once, blank-only, for the results that were already there. No form or route may send
-- them (`card-input.ts`), and no UPDATE names them (`NEVER_UPDATED`).
--
-- `ALTER TABLE … ADD COLUMN` only — the shape of 0012, 0017 and 0023. No rebuild, no DROP TABLE. Every existing row
-- reads NULL for all three, which is what they are. A CHECK naming another column is allowed on ADD COLUMN (D-227)
-- and is tested against the rows already there; all three are NULL on every one of them, so all pass.
--
-- ## The CHECKs, each named so `refusedBy` can say which fired
--
-- - Each column is a #result's only. The kind-conditional rule in `card.ts` says the same from the registry.
-- - Each is MetaTrader's: a card with no ticket holds none of them. (A typed result cannot type one — D-460.)
-- - A price is positive. The price and its scale are null together, and the scale is a power of ten — the set
--   `decimalsFor` accepts, written out because a CHECK cannot loop.
-- - The reason is one of three words.
--
-- Applied to his journal only by `pnpm db:migrate` (D-294), which takes the pre-migration image first (D-261b).

ALTER TABLE cards ADD COLUMN exit_price_scaled INTEGER
  CONSTRAINT exit_price_only_on_a_result
  CHECK (exit_price_scaled IS NULL OR (kind = 'RESULT' AND exit_price_scaled > 0))
  CONSTRAINT exit_price_is_metatraders
  CHECK (exit_price_scaled IS NULL OR mt5_ticket IS NOT NULL);

ALTER TABLE cards ADD COLUMN exit_price_scale INTEGER
  CONSTRAINT exit_price_has_its_scale
  CHECK ((exit_price_scale IS NULL) = (exit_price_scaled IS NULL))
  CONSTRAINT exit_price_scale_is_a_power_of_ten
  CHECK ( exit_price_scale IS NULL OR
          exit_price_scale IN (1, 10, 100, 1000, 10000, 100000, 1000000, 10000000, 100000000) );

ALTER TABLE cards ADD COLUMN exit_reason TEXT
  CONSTRAINT exit_reason_only_on_a_result
  CHECK (exit_reason IS NULL OR kind = 'RESULT')
  CONSTRAINT exit_reason_is_known
  CHECK (exit_reason IS NULL OR exit_reason IN ('STOP', 'TARGET', 'OTHER'))
  CONSTRAINT exit_reason_is_metatraders
  CHECK (exit_reason IS NULL OR mt5_ticket IS NOT NULL);
