import type { AlternativeStand, StandIns } from '../../shared/executor/one-order-gate.ts'
import type { OwnOrders } from '../../shared/executor/plan-orders.ts'
import { alternativesOf } from '../../shared/scenarios/standing.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import type { Db } from '../db/connection.ts'
import type { JudgedDay } from '../live/judged-day.ts'
import { getCard } from '../repository/cards.ts'
import { listOrdersOfPlan } from '../repository/executor-orders.ts'
import { handHoldsOf } from '../repository/plan-hand-holds.ts'
import { listScenarioMembers } from '../repository/scenario-groups.ts'

/** S7's own reading of a plan's orders against the day's deals (`ownOrdersOfJudged`), handed in by the service: importing it here would close a circle. */
export type OwnOrdersIn = (orders: readonly ExecutorOrder[], judged: JudgedDay | null) => OwnOrders

/**
 * **What may stand in a plan's place in MetaTrader** (D-1273) — one reading for the send (S7) and for «تمدید…» (D-1268, D-1269): an
 * either/or alternative that filled, and his own hand order. Judged on the caller's own judging, never on one read again here.
 * With none, a fill the journal itself holds (a #trade, a FILLED row) is still a fill; the deals say nothing.
 */
export function standInsOf(ownOrdersIn: OwnOrdersIn, db: Db, plan: Pick<Card, 'id' | 'account_id' | 'scenario_group_id'>, judged: JudgedDay | null): StandIns {
  return {
    alternative: plan.scenario_group_id === null ? 'none' : alternativeStandOf(ownOrdersIn, db, plan, judged),
    held_by_hand: handHoldsOf(db, [plan.id]).get(plan.id)?.released_at === null,
  }
}

function alternativeStandOf(ownOrdersIn: OwnOrdersIn, db: Db, plan: Pick<Card, 'id' | 'account_id'>, judged: JudgedDay | null): AlternativeStand {
  const stands = alternativesOf(listScenarioMembers(db, plan.account_id), plan.id)
    .map((other) => (other.state === 'filled' ? 'filled' : standOf(ownOrdersIn, db, other.id, judged)))
  return stands.includes('filled') ? 'filled' : stands.includes('unread') ? 'unread' : 'none'
}

/**
 * **An alternative with no live #trade of it** (D-1269): its trade is not recorded yet, never will be by itself (auto-record off), or
 * lies in the bin. Asked of its orders' rows, of the day's deals, and of an order he placed himself.
 */
function standOf(ownOrdersIn: OwnOrdersIn, db: Db, planId: string, judged: JudgedDay | null): AlternativeStand {
  const own = ownOrdersIn(listOrdersOfPlan(db, planId), judged).reason.key
  if (own === 'plan-filled') return 'filled'
  const ticket = getCard(db, planId)?.mt5_ticket ?? null
  if (ticket !== null && (ticket.startsWith('POSITION:') || judged?.deals.some((deal) => `ORDER:${String(deal.order)}` === ticket) === true)) return 'filled'
  // `settle-read`: settled not placed, and no read has freed it — S7 calls that order live already (`mayBeInMetaTrader`).
  return own === 'no-facts' || own === 'settle-read' ? 'unread' : 'none'
}
