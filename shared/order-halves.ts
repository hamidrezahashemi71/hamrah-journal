import type { OrderPairs } from './pyramids.ts'
import type { DayOrder } from './schemas/day-order.ts'

/**
 * **Which two MetaTrader orders are the halves of one two-target send** (PLAN-PARTS-2, D-1241) — pure. The executor's ledger knows the
 * pair by its own ids; MetaTrader numbers the orders. A half's number is the ledger's, once the EA's answer was read — and until
 * then the order's own mark (`H#<id>`, which the EA writes on it): both halves can fill before the journal reads that answer, and a
 * leg is numbered and written down at the first look, for good.
 */
export interface LedgerHalf {
  readonly id: string
  /** `ORDER:<n>`, once the EA's answer was read. */
  readonly order_ticket: string | null
}
export interface LedgerPair {
  readonly first: LedgerHalf
  readonly second: LedgerHalf
}

const numberOf = (ticket: string): number => Number(ticket.slice(ticket.indexOf(':') + 1))

/** The marks of the halves whose order number the ledger does not hold yet: MetaTrader may show the order before the answer is read. */
export const unansweredHalves = (pairs: readonly LedgerPair[]): ReadonlySet<string> =>
  new Set(pairs.flatMap(({ first, second }) => [first, second]).filter((half) => half.order_ticket === null).map((half) => `H#${half.id}`))

export function orderPairsOf(pairs: readonly LedgerPair[], orders: readonly Pick<DayOrder, 'ticket' | 'comment'>[]): OrderPairs {
  if (pairs.length === 0) return new Map()
  const marked = new Map(orders.flatMap((order) => (order.comment?.startsWith('H#') === true ? [[order.comment.slice(2), order.ticket] as const] : [])))
  const ticketOf = (half: LedgerHalf): string | null => half.order_ticket ?? marked.get(half.id) ?? null
  return new Map(pairs.flatMap(({ first, second }) => {
    const [one, two] = [ticketOf(first), ticketOf(second)]
    return one === null || two === null ? [] : [[numberOf(two), numberOf(one)] as const]
  }))
}
