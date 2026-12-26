import { pyramidsOf, type OrderPairs, type PyramidLeg } from './pyramids.ts'
import type { DayOrderRefusal } from './schemas/day-order.ts'
import type { DealsSnapshot } from './schemas/deal.ts'
import type { Ticket } from './schemas/primitives.ts'

/**
 * **What one deal that would not convert costs the read — its own position, and nothing else** (2026-10-13, D-518).
 * Pure. Until then one such deal failed the whole `/deals` read: on FeneFX-96938 a volume of 1.8399999999999999 lots
 * left the journal 1,656.55 USD behind the broker, with nothing on screen to say which deal it was.
 *
 * The connector now refuses that deal by its ticket and answers with the rest (`deals_refused`). But a position read
 * without one of its deals is a position read wrongly: its closed volume, its average exit and how far it went — each
 * written once — and the `#result` that settles its `#trade`. So **every deal of a refused deal's position is held
 * back with it**, here, once, where the reading enters the journal (`server/terminal/connector.ts`), and every
 * consumer of `snapshot.deals` meets a position that is either whole or not there. The refusals stay on the snapshot,
 * so the sync can name the ticket and the guard can decline to judge a day it cannot add up.
 */
export function withoutRefusedPositions(snapshot: DealsSnapshot): DealsSnapshot {
  if (snapshot.deals_refused.length === 0) return snapshot
  const withheld = new Set(snapshot.deals_refused.map((refusal) => refusal.position_id))
  const stamps = [...snapshot.deals_refused, ...snapshot.deals.filter((deal) => withheld.has(deal.position_id))].map((row) => row.broker_time_unix)
  return { ...snapshot, deals: snapshot.deals.filter((deal) => !withheld.has(deal.position_id)), withheld_times: [...snapshot.withheld_times, ...stamps] }
}

/**
 * **When the account traded — every trade, the ones held back included** (`data-integrity-reviewer`, D-518). Which
 * deposits are the initial balance is "those before the first trade" (`opening-deposits.ts`); asked of the deals
 * alone, a first trade that was held back would move that line and call a later deposit opening money.
 */
export function tradeStampsOf(snapshot: DealsSnapshot): { readonly broker_time_unix: number }[] {
  return [...snapshot.deals, ...snapshot.withheld_times.map((broker_time_unix) => ({ broker_time_unix }))]
}

/**
 * **Which pyramid each position is a leg of — unknown for a symbol one of whose deals was refused.** A pyramid is the
 * positions of one symbol opened while an earlier leg was open, and a position that is not in the read may be that
 * earlier leg: numbering the others without it would write a wrong leg on a `#trade`. Unknown, never guessed
 * (`pyramids.ts`).
 */
export function pyramidsWhereReadable(snapshot: DealsSnapshot, pairs?: OrderPairs): ReadonlyMap<number, PyramidLeg> {
  const unreadable = new Set(snapshot.deals_refused.map((refusal) => refusal.symbol))
  const legs = pyramidsOf(snapshot.deals, pairs)
  if (unreadable.size === 0) return legs
  const symbolOf = new Map(snapshot.deals.map((deal) => [deal.position_id, deal.symbol]))
  return new Map([...legs].map(([position, leg]) => [position, unreadable.has(symbolOf.get(position) ?? '') ? { state: 'unknown' } : leg]))
}

export interface ReadRefusal {
  readonly ticket: Ticket
  readonly symbol: string
  readonly refusal: { readonly reason: DayOrderRefusal['reason'] | 'deal-unconvertible'; readonly detail: string }
}

/** The rows the connector itself refused — deals first, then orders, each in ticket order — for the sync to name. */
export function readRefusalsOf(snapshot: DealsSnapshot): ReadRefusal[] {
  const byTicket = <Row extends { ticket: string }>(rows: readonly Row[]): Row[] => [...rows].sort((a, b) => a.ticket.localeCompare(b.ticket))
  return [
    ...byTicket(snapshot.deals_refused).map((deal) => ({ ticket: deal.ticket, symbol: deal.symbol, refusal: { reason: 'deal-unconvertible' as const, detail: deal.detail } })),
    ...byTicket(snapshot.orders_refused).map((order) => ({ ticket: order.ticket, symbol: order.symbol, refusal: { reason: order.reason, detail: order.detail } })),
  ]
}
