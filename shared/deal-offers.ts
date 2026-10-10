import { measurementOf } from './broker-clock.ts'
import { kindFilledFrom } from './card-kinds/index.ts'
import { linkCandidates } from './card-kinds/link.ts'
import type { CardKindId } from './card-kinds/types.ts'
import { clockBasis, offsetBy, type Measurement } from './clock-history.ts'
import type { Deal, DealsSnapshot } from './schemas/deal.ts'
import type { Instrument } from './schemas/instrument.ts'
import type { Ticket } from './schemas/primitives.ts'
import { tradeFillFor, type TradeFill, type TradeFillOutcome } from './trade-fill.ts'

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
 *
 * **Each deal is placed by the offset valid on its own date** (day 23B-5, D-358; D-353's gap closed): the kept
 * history with this read's own measurement last (`withReading`), as both syncs place theirs (D-352) — so a deal of
 * 10-23 filled by hand on 10-27, after the broker's clock moved, opens its form at the hour it happened. `clockHistory`
 * is required with no default, for D-352's reason: forgetting it must not quietly place by today's offset. A clock
 * this read could not measure places by the latest stored measurement, each deal "clock assumed" (D-380); with none
 * stored it places nothing (the day-21 fallback): the form keeps his own time.
 */
export function dealOffersFor(
  snapshot: DealsSnapshot,
  instruments: readonly Instrument[],
  taken: readonly Ticket[],
  clockHistory: readonly Measurement[],
): DealOffer[] {
  // A clock this read could not measure places by the latest stored measurement, every deal assumed (D-380).
  const basis = clockBasis(clockHistory, measurementOf(snapshot.clock))
  const byOrder = new Map(snapshot.opening_orders.map((order) => [order.order, order]))
  return snapshot.deals.map((deal) => ({
    deal,
    outcome: tradeFillFor(
      deal,
      byOrder.get(deal.order) ?? null,
      instruments,
      basis === null ? null : offsetBy(basis, deal.broker_time_unix),
      taken,
    ),
  }))
}

/** Just enough of a card to be a deal's plan: its kind, and the ticket it was filled from. */
export interface LinkableCard {
  readonly id: string
  readonly kind: CardKindId
  readonly mt5_ticket: string | null
}

/**
 * **The plan a deal belongs to, matched on the DEAL's OWN FIELDS** — never on MetaTrader's numbering.
 *
 * A deal states both the order that produced it (`order`) and the position it belongs to
 * (`position_id`), so each kind of plan ticket is matched against the field that names the same thing:
 *
 *     a plan holding POSITION:<n>  ->  the deal whose position_id is n
 *     a plan holding ORDER:<n>     ->  the deal whose order is n
 *
 * In MT5 a position's identifier is normally the opening order's ticket, which would make one comparison
 * do for both — and D-233 declined to depend on that, measured it to be true on his terminal anyway, and
 * this is what lets the code not care. Nothing here splits a stored ticket apart to guess a namespace.
 *
 * **Candidates are the live plans the caller passes.** The one-card fill passes the day's own cards, so there a
 * plan written on a different day is not matched and the link is null — the trade still saves, with every number
 * right, and he can still record from the plan by hand. The day sync (23A-2) passes every live plan in the
 * account that holds a ticket, so a plan from yesterday's pending order is found. Named rather than hidden.
 */
export function planForDeal<T extends LinkableCard>(
  fill: Pick<TradeFill, 'position_id' | 'order'>,
  cards: readonly T[],
): T | null {
  const byPosition = `POSITION:${String(fill.position_id)}`
  const byOrder = `ORDER:${String(fill.order)}`

  /**
   * **Which cards could be the plan is the REGISTRY's answer, asked rather than compared** (rule 7).
   *
   * The first draft of this function wrote `card.kind === 'PLAN'` and was refused twice over — by
   * `no-kind-literals.test.ts` for the literal, and by the ESLint rule for branching on a kind outside
   * `shared/card-kinds/` at all, even against a value read from the registry. Both were right, and
   * `linkCandidates` is where the comparison legally lives. It reads `linkedFrom` — the same field
   * `planLinkRefusal` enforces the link against — so what is offered and what is permitted agree.
   */
  const filled = kindFilledFrom('DEAL', 'opening')
  if (filled === null) return null

  return (
    linkCandidates(cards, filled.id).find(
      (card) => card.mt5_ticket === byPosition || card.mt5_ticket === byOrder,
    ) ?? null
  )
}

