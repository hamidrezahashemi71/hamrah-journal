import { pyramidsOf } from '../pyramids.ts'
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
 * today has its own opening in the read, so it is `unknown` only by joining a pyramid that was already open. A two-target
 * plan's two halves are one trade (D-1241).
 */
export function positionsOpenedToday(facts: GuardFacts, figures: DayFigures): number {
  const legs = pyramidsOf([...(facts.today?.dealsBefore ?? []), ...(facts.today?.deals ?? [])], facts.today?.pairs)
  const opened = new Set(figures.openings.map((deal) => deal.position_id))
  return [...opened].filter((positionId) => {
    const leg = legs.get(positionId)
    return leg === undefined || (leg.state === 'leg' && leg.leg_index === 1 && leg.half_of === undefined)
  }).length
}
