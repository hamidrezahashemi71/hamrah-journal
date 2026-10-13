import type { Card } from '../schemas/card.ts'

/**
 * **A pending order that IS a plan he already wrote** (PLAN-1, owner's instruction 2026-10-13). Pure.
 *
 * He sizes a position in the calculator, saves it as a `#plan`, and places the order in MetaTrader from the same
 * numbers. The next sync then meets a pending order with no card holding its ticket — and would write a second `#plan`
 * beside the first. A look-alike (`twinOf`) only unticks such a row and leaves the linking to him, because all it
 * compares is the symbol, the side, the size and a quarter of an hour. This compares the **order itself**:
 *
 * - the same symbol, side and volume, exactly — a volume is whole hundredths of a lot on both sides (D-517);
 * - the same entry and the same stop, **each within one unit of the last decimal the account's definition prices the
 *   symbol at** (`PRICE_TOLERANCE_UNITS`). That is the only "tick" these integers have, and it is there for one thing:
 *   a price read off one chart and typed into another terminal lands on the neighbouring tick. Two units apart is
 *   another order;
 * - the plan is open, holds no ticket, and has both prices — a plan with no stop cannot be said to be this order.
 *
 * The target is not compared: he moves it, and an order with no target is still the plan's order.
 *
 * **Exactly one such plan, or none.** Two plans that both fit are two intentions, and nothing here chooses between
 * them — the row then falls back to what it was before (a look-alike, unticked), and he links it himself.
 *
 * A match changes only the row's **default**: linked to his plan instead of written beside it. It is shown, it is in
 * the fingerprint, and the confirm is still his. Linking fills the plan's blank ticket and nothing he typed (D-311,
 * D-323) — `plan_source` stays null, which still truthfully says he wrote the intention himself.
 */

/** How far apart two prices may be and still be one order: one unit at the definition's own scale. */
export const PRICE_TOLERANCE_UNITS = 1

/** What an order is compared by — the seed its `#plan` row would be written from. */
export type OrderFacts = Pick<Card, 'symbol' | 'direction' | 'entry_price_scaled' | 'stop_price_scaled' | 'volume_lots_hundredths'>

const near = (typed: number | null, order: number | null): boolean =>
  typed !== null && order !== null && Math.abs(typed - order) <= PRICE_TOLERANCE_UNITS

/**
 * The one open, ticketless plan this order is — or null when none fits, or more than one does.
 *
 * `openPlans` are the account's own (one definition per symbol, so both sides hold their prices at the same scale —
 * a row whose scale differs from the definition's never reaches here: `planFillFor` refuses it first).
 */
export function planMatchOf(order: OrderFacts, openPlans: readonly Card[]): Card | null {
  if (order.symbol === null || order.direction === null || order.volume_lots_hundredths === null) return null
  const fitting = openPlans.filter(
    (plan) =>
      plan.mt5_ticket === null &&
      plan.symbol === order.symbol &&
      plan.direction === order.direction &&
      plan.volume_lots_hundredths === order.volume_lots_hundredths &&
      near(plan.entry_price_scaled, order.entry_price_scaled) &&
      near(plan.stop_price_scaled, order.stop_price_scaled),
  )
  return fitting.length === 1 ? (fitting[0] ?? null) : null
}
