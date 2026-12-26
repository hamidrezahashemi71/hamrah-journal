import { pyramidsOf, type OrderPairs } from '../pyramids.ts'
import type { Deal } from '../schemas/deal.ts'
import type { DayFigures } from './day-figures.ts'
import type { GuardFacts } from './facts.ts'

/**
 * **The trades he opened this broker day — positions, never legs** (GREEN-2, Q2; owner's ruling 2026-10-21, D-662).
 * Pure. Read by R6 and by the strip's «معامله n از max», so the two count alike.
 *
 * A pyramid is one position (D-656, GREEN-1's "trade N counts positions"): of today's opening deals, the ones that
 * opened a position which is the first leg of its pyramid. A later leg is not a trade, and neither is an add today to
 * a pyramid that began on an earlier day — whether the read numbers that pyramid from yesterday's deals
 * (`dealsBefore`), or, missing leg 1's opening, can only call it `unknown` (`shared/pyramids.ts`): a position opened
 * today has its own opening in the read, so it is `unknown` only by joining a pyramid that was already open.
 *
 * **A two-target plan's two halves are one trade** (D-1241; the owner's word, 2026-12-26: "a two-part trade counts as one trade"),
 * counted with the half that opened first — also when that half had already closed as the other filled (D-1242): the second then
 * begins a pyramid of its own (`pyramidsOf`), and is still no second trade.
 */
export function positionsOpenedToday(facts: GuardFacts, figures: DayFigures): number {
  const deals = [...(facts.today?.dealsBefore ?? []), ...(facts.today?.deals ?? [])]
  const legs = pyramidsOf(deals, facts.today?.pairs)
  const later = laterHalves(deals, facts.today?.pairs)
  const opened = new Set(figures.openings.map((deal) => deal.position_id))
  return [...opened].filter((positionId) => {
    if (later.has(positionId)) return false
    const leg = legs.get(positionId)
    return leg === undefined || (leg.state === 'leg' && leg.leg_index === 1)
  }).length
}

/** The positions that are the second-opened half of a pair whose first is in the deals too, open or closed since. */
function laterHalves(deals: readonly Deal[], pairs: OrderPairs = new Map()): ReadonlySet<number> {
  const openedBy = new Map<number, Deal>()
  for (const deal of deals) {
    const seen = openedBy.get(deal.order)
    if (deal.entry === 'IN' && (seen === undefined || deal.broker_time_unix < seen.broker_time_unix)) openedBy.set(deal.order, deal)
  }
  return new Set([...pairs].flatMap(([second, first]) => {
    const [a, b] = [openedBy.get(first), openedBy.get(second)]
    if (a === undefined || b === undefined) return []
    return [a.broker_time_unix < b.broker_time_unix || (a.broker_time_unix === b.broker_time_unix && a.position_id < b.position_id) ? b.position_id : a.position_id]
  }))
}
