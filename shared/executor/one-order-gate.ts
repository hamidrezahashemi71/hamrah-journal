import type { GateReason } from './gate-reason.ts'
import type { OwnOrders } from './plan-orders.ts'

/**
 * **What an either/or alternative's own orders say** (D-1273), the first that holds over all of them: one has **filled**; an order of
 * one ended in MetaTrader and no read of the day's deals made after that end says whether it part-filled (**unread**, D-718); none.
 */
export type AlternativeStand = 'filled' | 'unread' | 'none'

/** What may stand in the plan's place in MetaTrader (`server/executor/stand-ins.ts`) — required, so no builder leaves it out. */
export interface StandIns {
  readonly alternative: AlternativeStand
  /** «دستی گذاشتم» stands on the plan: held, and not released. */
  readonly held_by_hand: boolean
}

/** Nothing stands in its place — and the plan form's moment, which judges no S7 (`plan-gates.ts`). */
export const NO_STAND_INS: StandIns = { alternative: 'none', held_by_hand: false }

/** What S7 reads of the send's facts — `SendFacts` holds it all. */
interface OneOrderFacts {
  readonly plan: { readonly own_orders: OwnOrders; readonly scenario_group_id: string | null; readonly stand_ins: StandIns }
  readonly live: readonly { readonly scenario_group_id: string | null }[]
}

/**
 * **S7 — one order for one idea**: at most one live order per plan, none after its fill, and none while an alternative of its
 * either/or group has one (R20's groups). D-713's "one per plan, ever" is narrowed by his ruling (UX-9, D-1013): a plan whose orders
 * all ended unfilled may be sent again (ownOrdersOf); the sync keeps every one of them the plan's own (executorTickets).
 *
 * **Nor once an alternative has filled, nor under «دستی گذاشتم»** (D-1273, his ruling of 2026-12-27): each would be a second trade
 * where one was meant. An alternative's end not read yet refuses too, until the read (his answer of 2026-12-28): an absent fact is ✖.
 * An alternative that stands open with no live order refuses nothing.
 */
export function s7Verdict({ plan, live }: OneOrderFacts): { readonly pass: boolean; readonly reason: GateReason } {
  const refused = (reason: GateReason) => ({ pass: false, reason })
  if (!plan.own_orders.pass) return refused(plan.own_orders.reason)
  if (plan.scenario_group_id !== null && live.some((order) => order.scenario_group_id === plan.scenario_group_id)) return refused({ key: 'sibling-live' })
  if (plan.stand_ins.alternative === 'filled') return refused({ key: 'sibling-filled' })
  if (plan.stand_ins.alternative === 'unread') return refused({ key: 'sibling-unread' })
  if (plan.stand_ins.held_by_hand) return refused({ key: 'by-hand' })
  return { pass: true, reason: plan.own_orders.reason }
}
