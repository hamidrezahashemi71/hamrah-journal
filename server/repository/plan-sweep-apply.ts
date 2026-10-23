import { isStale } from '../../shared/plan-sweep.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { PlanSweep, StalePlan, SweepActor, SweepChoice } from '../../shared/schemas/plan-sweep.ts'
import { isNotTaken } from '../../shared/scenarios/standing.ts'
import type { Db } from '../db/connection.ts'
import { listExecutorTicketedPlans } from './executor-orders.ts'
import { getInstrument } from './instruments.ts'
import { listOpenPlans } from './open-plans.ts'
import { withdrawPlan } from './plan-closures.ts'
import { markMissed } from './plan-missed.ts'
import { addPlanSweep, keptToday } from './plan-sweeps.ts'
import { listScenarioMembers } from './scenario-groups.ts'

/**
 * **Yesterday's open plans, and his decision on each** (PLAN-SWEEP item 1–2). The decision goes through the writers
 * that already own it — `withdrawPlan` for «کنار گذاشتن», `markMissed` for «از دست رفت» (its verdict is read later for
 * the plan's own day, by `hypoWindow`) — and the `plan_sweeps` row beside it, in one transaction: all of a dialog's
 * answers or none. KEPT writes only the row: the plan stays open today and is listed again on a later day.
 */
export function listStaleCards(db: Db, accountId: string, today: string): Card[] {
  const members = listScenarioMembers(db, accountId)
  const kept = keptToday(db, accountId, today)
  // A plan the executor placed an order for holds that order's ticket for the sync (D-708): it is a ticketed plan here too.
  const lent = new Map(listExecutorTicketedPlans(db, accountId).map((plan) => [plan.id, plan.mt5_ticket]))
  return listOpenPlans(db, accountId).filter((plan) =>
    isStale({ id: plan.id, day: plan.day, mt5_ticket: plan.mt5_ticket ?? lent.get(plan.id) ?? null, not_taken: isNotTaken(members, plan.id) }, today, kept),
  )
}

/** The dialog's rows: the levels as the card holds them, and the scale to read them by (C4 — the instrument's own). */
export function listStalePlans(db: Db, accountId: string, today: string): StalePlan[] {
  return listStaleCards(db, accountId, today).map((plan) => ({
    card_id: plan.id,
    plan_day: plan.day,
    symbol: plan.symbol,
    direction: plan.direction,
    entry_price_scaled: plan.entry_price_scaled,
    stop_price_scaled: plan.stop_price_scaled,
    target_price_scaled: plan.target_price_scaled,
    price_scale: plan.symbol === null ? null : (getInstrument(db, accountId, plan.symbol)?.price_scale ?? null),
  }))
}

export interface SweepWrite {
  readonly accountId: string
  readonly today: string
  readonly choices: readonly { readonly card_id: string; readonly choice: SweepChoice }[]
  readonly actor: SweepActor
  readonly instant: Date
  readonly atWithOffset: string
  readonly newId: () => string
}

export function applySweep(db: Db, write: SweepWrite): PlanSweep[] {
  const written = { by: write.actor === 'owner' ? ('owner' as const) : ('system' as const) }
  const utc = write.instant.toISOString()
  return db.transaction(() =>
    write.choices.map(({ card_id, choice }) => {
      if (choice === 'WITHDRAWN') withdrawPlan(db, card_id, { id: write.newId(), at: write.atWithOffset }, written)
      if (choice === 'MISSED') markMissed(db, card_id, { utc, withOffset: write.atWithOffset }, written)
      return addPlanSweep(db, { card_id, account_id: write.accountId, broker_day: write.today, choice, actor: write.actor, at: utc })
    }),
  )()
}
