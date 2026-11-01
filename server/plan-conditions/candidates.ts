import { brokerDayOfUnix } from '../../shared/broker-day.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { LivePosition } from '../../shared/schemas/live.ts'
import { ticketNumber } from '../../shared/schemas/primitives.ts'
import type { Db } from '../db/connection.ts'
import { listOpenPlans } from '../repository/open-plans.ts'
import { listPlanPositionTickets, listWatchablePlans } from '../repository/plan-watch.ts'

/**
 * **The plans whose rules the engine watches now** (D-860, the owner's "every OPEN #plan and every open position's plan"):
 *
 * - **Today's open plans** — open as `listOpenPlans` derives it (no trade recorded from it, no closure, not missed), and
 *   **saved on today's broker day**: a plan is day-scoped (D-705), its levels true on the day it was written (D-706).
 *   Judged by the broker day of its own save, never by `card.day` — his local day, half an hour to an hour and a half
 *   ahead of the broker's around midnight (`data-integrity-reviewer`, D-866).
 * - **Every plan whose position MetaTrader holds open now**, whatever day it was written — with that position's open
 *   time, which leg 2 is measured from. The positions are the guard's last read (no second poll, D-857); null when it has
 *   none, and then no plan is watched as holding a position.
 *
 * Only plans with a rule, by the one predicate (`listWatchablePlans`). A plan in both lists is one candidate.
 */
export interface Candidate {
  readonly card: Card
  /** The open position the plan leads to: when it opened, broker clock. */
  readonly position: { readonly openedAt: number } | null
}

export function candidatesOf(db: Db, accountId: string, brokerDay: string, brokerOffsetMinutes: number, positions: readonly LivePosition[] | null): Candidate[] {
  const openedAt = new Map((positions ?? []).map((position) => [ticketNumber(position.ticket), position.opened_broker_time_unix]))
  const positionOf = new Map<string, number>()
  for (const { plan_id, ticket } of listPlanPositionTickets(db, accountId)) {
    const opened = openedAt.get(ticketNumber(ticket))
    if (opened !== undefined && !positionOf.has(plan_id)) positionOf.set(plan_id, opened)
  }
  const savedOn = (card: Card): string => brokerDayOfUnix(Math.floor(Date.parse(card.created_at) / 1000) + brokerOffsetMinutes * 60)
  const today = listOpenPlans(db, accountId).filter((card) => savedOn(card) === brokerDay).map((card) => card.id)
  return listWatchablePlans(db, accountId, [...new Set([...today, ...positionOf.keys()])]).map((card) => {
    const opened = positionOf.get(card.id)
    return { card, position: opened === undefined ? null : { openedAt: opened } }
  })
}
