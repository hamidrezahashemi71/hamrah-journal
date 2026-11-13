import { z } from 'zod'

import type { DayOrder } from './day-order.ts'

/**
 * **How a `#trade`'s opening order was placed** — 0069, GREEN-4 (D-983).
 *
 * MetaTrader's type of the order whose deal opened the position, in the journal's three words: a market order is
 * `MARKET`, a buy or sell stop `STOP`, a buy or sell limit `LIMIT`. Read from the connector's day read — the deal names
 * its order, and the read returns every order of the window with its `placed_type` (`day-order.ts`) — so no recorder or
 * connector change carries it (the owner's plan-mode ruling, 2026-11-13).
 *
 * **Unknown stays null and says nothing** (his brief: "a trade with no known order type shows nothing"): a trade he
 * typed, an order the terminal did not return, and a stop-limit, which arms as a stop and fills as a limit and is none
 * of the three — his executor places none, and a fourth word is his to rule. A broker fact, as `exit_reason` is: the
 * sync's to write, never a form's; never money.
 */
export const ORDER_TYPES = ['MARKET', 'STOP', 'LIMIT'] as const
export const OrderTypeSchema = z.enum(ORDER_TYPES)
export type OrderType = z.infer<typeof OrderTypeSchema>

const OF_PLACED: Readonly<Partial<Record<DayOrder['placed_type'], OrderType>>> = {
  BUY: 'MARKET', SELL: 'MARKET', BUY_STOP: 'STOP', SELL_STOP: 'STOP', BUY_LIMIT: 'LIMIT', SELL_LIMIT: 'LIMIT',
}

/** MetaTrader's word for the order, as the journal keeps it — null for a stop-limit, a close-by, or no order read. */
export function orderTypeOf(placed: DayOrder['placed_type'] | undefined): OrderType | null {
  return placed === undefined ? null : (OF_PLACED[placed] ?? null)
}

/** The `ORDER:` ticket the day read files a deal's order under — the deal carries the bare number (`deal.ts`). */
export const orderTicketOf = (order: number): string => `ORDER:${String(order)}`

/**
 * **The opening order's type of each deal in one read** — the day sync's rows and the blank-only pass both ask it, of
 * the same read, so a card is written from what that read said and nothing else.
 */
export function orderTypesOfRead(orders: readonly Pick<DayOrder, 'ticket' | 'placed_type'>[]): (order: number) => OrderType | null {
  const placed = new Map(orders.map((one) => [one.ticket, one.placed_type]))
  return (order) => orderTypeOf(placed.get(orderTicketOf(order)))
}
