import { brokerStampIso } from '../broker-clock.ts'
import type { Placement } from '../clock-history.ts'
import type { Card } from '../schemas/card.ts'
import type { DayOrder } from '../schemas/day-order.ts'
import { ClosedOrderStateSchema } from '../schemas/plan-closure.ts'
import type { ClosureFacts, ClosureRow, SyncedRow } from './proposal.ts'

/**
 * **The plans the broker's own order state closes** (day 23B-5, HAMRAH_DAY_SYNC_SPEC §3 and §6, D-359). Pure.
 *
 * A pending order that ended without filling — CANCELED, EXPIRED or REJECTED — and a live `#plan` that holds its ticket:
 * that plan is closed, with the order's state and the broker's stamp of its end as evidence. Matched **by ticket only**,
 * never by symbol, price or time: a plan he typed with no ticket is not this, and "I withdrew this plan" is his way
 * to close it. An order with no plan is a `#plan` row in `propose.ts`, carrying its closure and unticked.
 *
 * A closure belongs to the day the order **ended**, placed by the offset of that date — the setup may be days before,
 * and the plan is wherever he filed it.
 */

/** How an order ended, when it ended unfilled; null for any other state, or an end the broker did not stamp. */
export function closureFactsOf(order: DayOrder, placed: (stamp: number) => Placement): (ClosureFacts & { readonly placement: Placement }) | null {
  const state = ClosedOrderStateSchema.safeParse(order.state)
  if (!state.success || order.done_unix === null) return null
  const placement = placed(order.done_unix)
  return { state: state.data, broker_time: brokerStampIso(order.done_unix), closed_at: placement.instant, placement }
}

export interface ClosureInput {
  /** Pending orders that ended unfilled, from the read, oldest first. */
  readonly ended: readonly DayOrder[]
  /** Every live plan holding a ticket. */
  readonly plans: readonly Card[]
  /** The ids of plans a closure already holds. */
  readonly closedPlanIds: ReadonlySet<string>
  /** The ids of open plans — no live trade recorded from it, no closure. */
  readonly openPlanIds: ReadonlySet<string>
  readonly placed: (stamp: number) => Placement
  readonly inScope: (day: string) => boolean
}

export function closureRows(input: ClosureInput): { closures: ClosureRow[]; synced: SyncedRow[] } {
  const closures: ClosureRow[] = []
  const synced: SyncedRow[] = []
  for (const order of input.ended) {
    const facts = closureFactsOf(order, input.placed)
    const plan = input.plans.find((card) => card.mt5_ticket === order.ticket)
    if (facts === null || plan === undefined || !input.inScope(facts.placement.day)) continue
    if (input.closedPlanIds.has(plan.id)) {
      synced.push({ ticket: order.ticket, kind: plan.kind })
      continue
    }
    // A plan a trade is recorded from is not open, and an order that filled part of itself is not "never became a
    // trade": nothing to close.
    if (!input.openPlanIds.has(plan.id)) continue
    const { placement, ...evidence } = facts
    closures.push({
      ...evidence, ticket: order.ticket, plan: { card_id: plan.id, occurred_at: plan.occurred_at }, symbol: order.symbol,
      day: placement.day, clock_assumed: placement.assumed,
    })
  }
  return { closures, synced }
}
