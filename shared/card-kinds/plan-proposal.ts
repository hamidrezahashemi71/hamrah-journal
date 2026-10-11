import { DAY_SECONDS, brokerMidnight } from '../broker-day.ts'
import { placeBy, type ClockBasis } from '../clock-history.ts'
import type { Card } from '../schemas/card.ts'
import { kindFilledFrom } from './index.ts'
import { cardsOfKind, linkCandidates } from './link.ts'

/**
 * **The one plan of his a recorded trade may have come from — offered, never written** (5L-B-fix; owner's ruling,
 * 2026-10-11). An automatic `#trade` is written at the entry whether or not a `#plan` exists, and a ticket is the only
 * thing that links the two by itself (`planForDeal`). For a plan he typed there is no ticket, so the link is his to
 * make — and this says when one click is enough.
 *
 * A trade holding a deal's ticket, with no plan yet, is offered a plan when **exactly one** open plan of his:
 * - holds no ticket (a plan holding one is its own order's, and the ticket decides that);
 * - is on the same symbol and the same side;
 * - was written on the trade's **broker day** — the deal's own stamp names it, and the plan's instant is placed in it
 *   by the broker's clock as it was measured (`placeBy`), so nothing reads this machine's day.
 *
 * Zero, or several: nothing is offered, and the trade's form still lets him choose. Derived on every read and stored
 * nowhere — once the link is made the plan is no longer open, and the offer is gone with it. Not the day sync's
 * look-alike (`twinOf`, D-326): that one asks for the same volume within fifteen minutes, because it sits in a preview
 * he is about to confirm; this one is a suggestion on a card that is already written.
 *
 * Pure: no SQL, no clock. Which cards are trades and which are plans is the registry's answer (rule 7).
 */
export interface PlanProposal {
  readonly trade_id: string
  readonly plan_id: string
  /** The plan's own instant, for the button's words. */
  readonly plan_occurred_at: string
}

/** `cards` are the account's live cards holding a ticket; `openPlans` its open plans; `basis` null when no clock was ever measured. */
export function planProposals(cards: readonly Card[], openPlans: readonly Card[], basis: ClockBasis | null): PlanProposal[] {
  const tradeKind = kindFilledFrom('DEAL', 'opening')
  if (tradeKind === null || basis === null) return []
  const typed = linkCandidates(openPlans, tradeKind.id).filter((plan) => plan.mt5_ticket === null)

  return cardsOfKind(cards, tradeKind.id).flatMap((trade): PlanProposal[] => {
    if (trade.mt5_ticket === null || trade.mt5_broker_time === null || trade.from_plan_card_id !== null || trade.symbol === null) return []
    const [brokerDay = ''] = trade.mt5_broker_time.split('T')
    const from = Date.parse(placeBy(basis, brokerMidnight(brokerDay)).instant)
    const to = Date.parse(placeBy(basis, brokerMidnight(brokerDay) + DAY_SECONDS).instant)
    const candidates = typed.filter((plan) => {
      const at = Date.parse(plan.occurred_at)
      return plan.symbol === trade.symbol && plan.direction === trade.direction && at >= from && at < to
    })
    const [plan] = candidates
    return plan === undefined || candidates.length !== 1 ? [] : [{ trade_id: trade.id, plan_id: plan.id, plan_occurred_at: plan.occurred_at }]
  })
}
