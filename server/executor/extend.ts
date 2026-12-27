import { brokerDayStart, brokerNowUnix } from '../../shared/broker-day.ts'
import { cancelTimeOf, type ConditionReason } from '../../shared/executor/cancel-conditions.ts'
import { whyNotExtendable, type NotExtendable } from '../../shared/executor/extendable.ts'
import { alternativesOf } from '../../shared/scenarios/standing.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { OwnOrders } from '../../shared/executor/plan-orders.ts'
import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import type { Db } from '../db/connection.ts'
import type { JudgedDay } from '../live/judged-day.ts'
import { getCard } from '../repository/cards.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { listOrdersOfPlan } from '../repository/executor-orders.ts'
import { structuralTouchOf } from '../repository/plan-condition-events.ts'
import { extendPlan, getClosure, isRecorded } from '../repository/plan-closures.ts'
import { handHoldsOf } from '../repository/plan-hand-holds.ts'
import { listScenarioMembers } from '../repository/scenario-groups.ts'

/**
 * **«تمدید…»: an expired plan opened again with a new time** (SCAN-2, the plan's §3C) — the journal alone is written: its closure
 * lifted, its «ساعت انقضا» set, one line of its history, in one transaction. **No order, no ledger row, no request file**: the page
 * then opens the send dialog, and «ارسال» in it is his, judged by every gate.
 *
 * Judged on the server at the press, on MetaTrader's own day: the EA answers EXPIRED from the order's state, never from a part
 * fill made while it was off (D-718), so the plan waits for a read of the day's deals made after that end — S7's own rule.
 */
export interface ExtendDeps {
  readonly db: Db
  readonly judgedOf: (accountId: string) => JudgedDay | null
  readonly now: () => Date
}

/** S7's own reading of a plan's orders against the day's deals (`ownOrdersOfJudged`), handed in by the service: importing it here would close a circle. */
type OwnOrdersIn = (orders: readonly ExecutorOrder[], judged: JudgedDay) => OwnOrders

export type ExtendRefused =
  | { readonly refused: 'not-found' | 'deals-unread' | 'no-clock' | NotExtendable }
  | { readonly refused: 'time'; readonly reason: ConditionReason }

export function extendWith(ownOrdersIn: OwnOrdersIn, deps: ExtendDeps, planId: string, until: string): Card | ExtendRefused {
  const { db } = deps
  const plan = getCard(db, planId)
  if (plan === null) return { refused: 'not-found' }
  const instant = deps.now()
  const judged = deps.judgedOf(plan.account_id)
  if (judged === null) return { refused: 'no-clock' }
  const brokerNow = brokerNowUnix(instant, judged.facts.brokerOffsetMinutes)
  const orders = listOrdersOfPlan(db, planId)
  const why = whyNotExtendable({
    plan, closure: getClosure(db, planId)?.source ?? null, recorded: isRecorded(db, planId),
    heldByHand: handHoldsOf(db, [planId]).get(planId)?.released_at === null,
    otherFilled: alternativesOf(listScenarioMembers(db, plan.account_id), planId).some((other) => other.state === 'filled' || hasFilled(ownOrdersIn, db, other.id, judged)),
    touchedLevel: structuralTouchOf(db, planId)?.level_scaled ?? null, orders, brokerNow,
  })
  if (why !== null) return { refused: why }
  const own = ownOrdersIn(orders, judged)
  if (!own.pass) return { refused: own.reason.key === 'plan-filled' ? 'filled' : 'deals-unread' }
  const { row, expiry_unix: end } = cancelTimeOf(brokerNow, { by: 'until', clock: until })
  if (end === null) return { refused: 'time', reason: row.reason }
  return extendPlan(db, planId, (end - brokerDayStart(end)) / 60, BY_OWNER, nowIsoWithOffset(instant))
}

/**
 * **An alternative that filled with no live #trade of it** (D-1269): its trade is not recorded yet, never will be by itself
 * (auto-record off), or lies in the bin. Asked of its orders' rows, of the day's deals, and of an order he placed himself. An
 * unread end of the alternative is no fill: only `plan-filled` counts.
 */
function hasFilled(ownOrdersIn: OwnOrdersIn, db: Db, planId: string, judged: JudgedDay): boolean {
  if (ownOrdersIn(listOrdersOfPlan(db, planId), judged).reason.key === 'plan-filled') return true
  const ticket = getCard(db, planId)?.mt5_ticket ?? null
  return ticket !== null && (ticket.startsWith('POSITION:') || judged.deals.some((deal) => `ORDER:${String(deal.order)}` === ticket))
}
