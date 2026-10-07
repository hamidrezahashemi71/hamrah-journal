import type { BrokerClock } from './broker-clock.ts'
import type { Deal, DealsSnapshot } from './schemas/deal.ts'
import type { Instrument } from './schemas/instrument.ts'
import type { Ticket } from './schemas/primitives.ts'
import { tradeFillFor, type TradeFillOutcome } from './trade-fill.ts'

/**
 * **A whole reading of deals turned into offers — the list-level question** (21C), where
 * `trade-fill.ts` answers the row-level one.
 *
 * Its own file for two reasons. `DealOffer` used to live in `server/http/terminal-deals.ts`, which the
 * client imported a type out of across a layer boundary; and `trade-fill.ts` was at its line ceiling, so
 * the choice was trim its reasoning or extract — and the ratchet's own note says extract (D-141).
 *
 * The seam is real rather than convenient: one deal's verdict is a rule about that deal, and **which
 * order belongs to it is a rule about the list**.
 */

/** One deal, beside what the journal would do with it. */
export interface DealOffer {
  readonly deal: Deal
  readonly outcome: TradeFillOutcome
}

/**
 * **Every deal in a reading with its verdict, and the opening order joined on here, once.**
 *
 * The join lives in `shared/` rather than at each caller because it is a rule, not plumbing: *a deal's
 * stop is the one on the order the deal itself names*. The route and the e2e's stub both come through
 * here, so neither can drift into matching on `position_id`, on MetaTrader's numbering convention
 * (D-233 declined to depend on it), or on list order.
 *
 * A deal with no matching order gets `null` and is **still offered** — see `tradeFillFor`'s seed: the
 * journal then knows of no stop on that trade, which is the honest answer and not a refusal.
 */
export function dealOffersFor(
  snapshot: DealsSnapshot,
  instruments: readonly Instrument[],
  clock: BrokerClock,
  taken: readonly Ticket[],
): DealOffer[] {
  const byOrder = new Map(snapshot.opening_orders.map((order) => [order.order, order]))
  return snapshot.deals.map((deal) => ({
    deal,
    outcome: tradeFillFor(deal, byOrder.get(deal.order) ?? null, instruments, clock, taken),
  }))
}
