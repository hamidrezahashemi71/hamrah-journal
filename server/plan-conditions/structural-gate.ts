import { ownOrdersOf } from '../../shared/executor/plan-orders.ts'
import type { Dealt } from '../../shared/plan-lapse.ts'
import type { ScenarioMember } from '../../shared/schemas/scenario.ts'
import { isNotTaken } from '../../shared/scenarios/standing.ts'
import type { Db } from '../db/connection.ts'
import { listOrdersOfPlan } from '../repository/executor-orders.ts'
import type { Candidate } from './candidates.ts'

/**
 * **Whose structural cancel the engine judges** (PLAN-CANCEL-1A; data-integrity-reviewer's M3) — "before the plan fills"
 * is a fact the engine must know, not guess: a touch is kept for good, and a sell limit that filled, took its profit and
 * was not yet recorded must not read as a plan its cancel voided. So only a plan that is surely unfilled:
 *
 * - **no MetaTrader ticket of its own** — a plan filled from the terminal is the broker's (D-359);
 * - **not a decided either/or alternative** — the lapse rule's own population (`listLapseCandidates`);
 * - **the guard has read the positions, and holds none of this plan's** — null is "no read", never "none";
 * - **never placed** — no order, or only refusals that left nothing in MetaTrader (`ownOrdersOf`: `no-live`, or `resend`
 *   with no order holding a ticket): the close rule's own population (scope-warden's narrowing), and no fill MetaTrader
 *   has not reported can stand behind it (the reviewer's minor 3 on the diff). A plan whose order is or was in
 *   MetaTrader is the EA's: its price condition, when it carries one, removes it.
 *
 * Pure apart from reading its orders.
 */
export function judgesStructural(db: Db, candidate: Candidate, facts: {
  readonly positionsRead: boolean
  readonly dealt: Dealt | null
  readonly members: readonly ScenarioMember[]
}): boolean {
  const { card, position } = candidate
  if (card.mt5_ticket !== null || position !== null || !facts.positionsRead || isNotTaken(facts.members, card.id)) return false
  const orders = listOrdersOfPlan(db, card.id)
  if (orders.some((order) => order.order_ticket !== null)) return false
  const { key } = ownOrdersOf(orders, facts.dealt?.tickets ?? new Set()).reason
  return key === 'no-live' || key === 'resend'
}
