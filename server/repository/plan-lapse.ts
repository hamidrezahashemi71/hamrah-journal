import { PLAN_CLOSURE_FIELD, PLAN_EXTENDED_FIELD } from '../../shared/card-revisions/fields.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import type { PlanHandHold } from '../../shared/schemas/plan-hand-hold.ts'
import { OWN_CLOSURE_SOURCES } from '../../shared/schemas/plan-closure.ts'
import { isNotTaken } from '../../shared/scenarios/standing.ts'
import type { Db } from '../db/connection.ts'
import { listRevisions } from './card-revisions.ts'
import { listOrdersOfPlan } from './executor-orders.ts'
import { listOpenPlans } from './open-plans.ts'
import { handHoldsOf } from './plan-hand-holds.ts'
import { listScenarioMembers } from './scenario-groups.ts'

/**
 * **The open plans the lapse rule judges** (UX-11 item 14, D-1030) — each with every order it ever had and its last
 * «باز کردن دوباره». Open is `listOpenPlans`' (no trade recorded, no closure, not missed, with a position) — the sweep's
 * own source; a plan holding a MetaTrader ticket is the broker's to close (D-359) and a decided either/or alternative is
 * not open (D-705), so neither is offered. **And its hand hold** (0078, UX-11A2): held, or released at a moment that is one
 * more of his last acts (D-1037); null when he never held it.
 */
export interface LapseCandidate {
  readonly plan: Card
  readonly orders: readonly ExecutorOrder[]
  readonly reopenedMs: number | null
  readonly hand: PlanHandHold | null
}

export function listLapseCandidates(db: Db, accountId: string): LapseCandidate[] {
  const members = listScenarioMembers(db, accountId)
  const plans = listOpenPlans(db, accountId).filter((plan) => plan.mt5_ticket === null && !isNotTaken(members, plan.id))
  const holds = handHoldsOf(db, plans.map((plan) => plan.id))
  return plans.map((plan) => ({ plan, orders: listOrdersOfPlan(db, plan.id), reopenedMs: lastReopenOf(db, plan.id), hand: holds.get(plan.id) ?? null }))
}

/** What his own undo lifts: a closure without evidence, and «از دست رفت» (its «برگرداندن», reviewer's M2). */
const OWN: ReadonlySet<unknown> = new Set([...OWN_CLOSURE_SOURCES, 'MISSED'])

/**
 * **His last «باز کردن دوباره»** — the newest line of the plan's history lifting a closure without evidence (`reopenPlan`
 * writes it with the closure it lifted) or taking «از دست رفت» back (`unmarkMissed`, the same act: he made it open again,
 * knowing the day). «تمدید…» is the same act on a plan still open (D-1268): its fifteen minutes run from it. Not a column: an undo deletes what it lifts, and the line is the record.
 */
export function lastReopenOf(db: Db, cardId: string): number | null {
  const reopen = listRevisions(db, cardId).find((revision) =>
    revision.changes.some((change) => change.field === PLAN_EXTENDED_FIELD || (change.field === PLAN_CLOSURE_FIELD && change.to === null && OWN.has(change.from))))
  return reopen === undefined ? null : Date.parse(reopen.at)
}
