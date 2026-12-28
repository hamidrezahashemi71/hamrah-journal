import { brokerDayStart, brokerNowUnix } from '../../shared/broker-day.ts'
import { cancelTimeOf, type ConditionReason } from '../../shared/executor/cancel-conditions.ts'
import { whyNotExtendable, type NotExtendable } from '../../shared/executor/extendable.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import type { JudgedDay } from '../live/judged-day.ts'
import { getCard } from '../repository/cards.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { listOrdersOfPlan } from '../repository/executor-orders.ts'
import { structuralTouchOf } from '../repository/plan-condition-events.ts'
import { extendPlan, getClosure, isRecorded } from '../repository/plan-closures.ts'
import { standInsOf, type OwnOrdersIn } from './stand-ins.ts'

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

export type ExtendRefused =
  | { readonly refused: 'not-found' | 'deals-unread' | 'no-clock' | NotExtendable }
  | { readonly refused: 'time'; readonly reason: ConditionReason }

function extendWith(ownOrdersIn: OwnOrdersIn, deps: ExtendDeps, planId: string, until: string): Card | ExtendRefused {
  const { db } = deps
  const plan = getCard(db, planId)
  if (plan === null) return { refused: 'not-found' }
  const instant = deps.now()
  const judged = deps.judgedOf(plan.account_id)
  if (judged === null) return { refused: 'no-clock' }
  const brokerNow = brokerNowUnix(instant, judged.facts.brokerOffsetMinutes)
  const orders = listOrdersOfPlan(db, planId)
  // An alternative's end not read yet is no fill here: nothing is sent, and the send asks again (S7, D-1273).
  const standIns = standInsOf(ownOrdersIn, db, plan, judged)
  const why = whyNotExtendable({
    plan, closure: getClosure(db, planId)?.source ?? null, recorded: isRecorded(db, planId),
    heldByHand: standIns.held_by_hand,
    otherFilled: standIns.alternative === 'filled',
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
 * **What asks S7's own reading and sends nothing**, bound to it once by the service: «تمدید…», and whether an alternative of the plan
 * filled, which «تکثیر» asks beside S7's key (D-1275; null: no such plan in the journal).
 */
export const askedOfS7 = (ownOrdersIn: OwnOrdersIn) => ({
  extend: (deps: ExtendDeps, planId: string, until: string) => extendWith(ownOrdersIn, deps, planId, until),
  alternativeFilled: ({ db, judgedOf }: ExtendDeps, planId: string): boolean | null => {
    const plan = getCard(db, planId)
    if (plan === null || plan.deleted_at !== null) return null
    return standInsOf(ownOrdersIn, db, plan, judgedOf(plan.account_id)).alternative === 'filled'
  },
})
