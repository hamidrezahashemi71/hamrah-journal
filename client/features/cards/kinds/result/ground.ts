import type { ResultTrade } from '../../../../../shared/plan-outcome.ts'
import type { CardGround } from '../../../../design/index.ts'
import { outcomeGroundOf } from '../outcomeGround.ts'

/**
 * **A #result's ground** (UX-13 item 2, the plan's §2.3; D-1151): its OWN figure's sign — the amount printed on it, never
 * its trade's net (the two differ in sign on 4 of his 140 results: a part in profit of a trade that lost, an entry's
 * commission that took a trade to 0) — and only once its trade is closed whole, or when it settles none (a close he typed
 * is closed by nature). A part of a trade still open, a trade the day does not hold, a veiled day — plain.
 */
export function resultGroundOf(facts: { readonly net_minor: number; readonly trade: ResultTrade; readonly veiled: boolean }): CardGround {
  const closed = facts.trade.state === 'none' || facts.trade.state === 'closed'
  return closed ? outcomeGroundOf(facts.net_minor, facts.veiled) : 'plain'
}
