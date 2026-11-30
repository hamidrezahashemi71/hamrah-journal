import { brokerStampIso } from '../broker-clock.ts'
import type { DayOrder, OrdersRead } from '../schemas/day-order.ts'
import { sideOfDeal, type Deal, type DealType } from '../schemas/deal.ts'
import type { ExecutorOrder } from '../schemas/executor-order.ts'
import { outcomeUnknown } from './plan-orders.ts'

/**
 * **A send MetaTrader answered unclearly, settled from its own orders** (EXEC-SENT-1, D-1102; his ruling of 2026-11-25
 * 14:37, his answers of 15:48: Q1 = A — by the executor's mark — and Q2 = A). Pure: no clock, no file, no SQL — the read,
 * the request's numbers and the heartbeat's magic are handed in (scope-warden's condition 3). `settleVerdictOf` and
 * `followedEndOf` are the settle pass's (`server/executor/settle-pass.ts`); `markFreeAfter` is S7's (`ownOrdersOfJudged`,
 * `mayBeInMetaTrader`); `candidateOf` and `markSeen` are his word's (`settle-owner.ts`, D-1105). **A read of another login's judges nothing** (D-1103): an account can be bound to another number,
 * and that account's orders say nothing of this one's — an absence in them least of all.
 *
 * A **doubt** is a REFUSED row whose answer cannot rule out a placed order (`outcomeUnknown`: DUPLICATE_ID, or a
 * SEND_FAILED whose code is not a definite refusal) and that nobody has settled. Its order is the executor's when it
 * carries the request's own mark — the comment `H#<id>` the EA writes on every order (Core l. 595) and, when the
 * heartbeat is readable, the EA's magic.
 */

/** The verdict table's V9: a "not placed" needs a read asked at least this long after the doubt arose (§2.3). */
export const SETTLE_ABSENT_AFTER_MS = 60_000
/** V9's belt: an opening deal of the request's symbol and side is looked for from this long before its writing. */
export const BELT_LEAD_SECONDS = 5

/** One deals read as the settle rules judge it: when it was asked, its orders and their wholeness, and its deals. */
export interface SettleRead {
  readonly atMs: number
  /** Null when the judging handed on no orders at all (one made by hand: the guard always does, D-1104). */
  readonly orders: OrdersRead | null
  readonly deals: readonly Deal[]
}

/** The request's own numbers, from its file (`parseRequest`, read by the server pass); null when the file is gone. */
export interface SettleRequest {
  readonly symbol: string
  /** The opening deal's type a fill of it would have: BUY for a long, SELL for a short. */
  readonly side: DealType
  readonly lotsHundredths: number
  readonly createdBrokerUnix: number
}

export interface SettleFacts {
  /** The EA heartbeat's magic, when it is readable; null otherwise — then the comment alone is the mark. */
  readonly magic: number | null
  readonly request: SettleRequest | null
  /** `ORDER:<n>` → the ref of ANOTHER live card that holds it as its own ticket (a #plan a day sync made of it): V7. */
  readonly heldElsewhere: ReadonlyMap<string, string>
}

/**
 * What MetaTrader showed of the order, in the shapes a decision may hold (`executor_settlement_shape`): a fill names its
 * position and its moment, an expiry or a removal its moment, a placed order neither.
 */
export type FoundShape =
  | { readonly status: 'PLACED'; readonly position: null; readonly endedBroker: null }
  | { readonly status: 'FILLED'; readonly position: string; readonly endedBroker: string }
  | { readonly status: 'EXPIRED' | 'REMOVED'; readonly position: null; readonly endedBroker: string }
export type FoundEnd = Exclude<FoundShape, { readonly status: 'PLACED' }>

export type SettleVerdict =
  /** V1 `unread` (no read, or one asked before the doubt), V2 `unmarked` (an older connector), V8 / V10 `looking`. */
  | { readonly verdict: 'none'; readonly why: 'unread' | 'unmarked' | 'looking' }
  /** V7: the marked order is another live card's own ticket — that card is settled first (data-integrity-reviewer M5). */
  | { readonly verdict: 'held'; readonly ticket: string; readonly card: string }
  /** V3–V6: the row becomes what MetaTrader shows, with its ticket — and its position and end moment when it has them. */
  | ({ readonly verdict: 'found'; readonly ticket: string } & FoundShape)
  /** V9: whole, connected, a minute after the doubt, no mark, no fill of its numbers. */
  | { readonly verdict: 'not-placed' }

type Row = Pick<ExecutorOrder, 'id' | 'login' | 'status' | 'refusal' | 'retcode' | 'settled_by' | 'updated_at'>

/** A doubt: REFUSED, unclear, and nobody's decision yet (`outcomeUnknown` reads `settled_by` too). */
export const isDoubt = (row: Pick<ExecutorOrder, 'status' | 'refusal' | 'retcode' | 'settled_by'>): boolean => outcomeUnknown(row)

/** The comment the EA writes on the order of request `id` (`HamrahExecutorCore.mqh`: `"H#" + r.id`). */
export const commentOf = (id: string): string => `H#${id}`

/** The request's mark on an order: its comment, and — when the heartbeat says it — the EA's magic. */
export const markOf = (order: Pick<DayOrder, 'comment' | 'magic'>, id: string, magic: number | null): boolean =>
  order.comment === commentOf(id) && (magic === null || order.magic === magic)

/** Whether the read shows any order with this row's comment, of any magic and in any state — of its own login's read. */
export const markSeen = (row: Pick<ExecutorOrder, 'id' | 'login'>, orders: OrdersRead | null): boolean =>
  orders !== null && orders.login === row.login && orders.orders.some((order) => order.comment === commentOf(row.id))

/** Whether a read can be judged by the mark at all: its connector reports `connected` and every order's two fields. */
export function marksReadable(orders: OrdersRead | null): orders is OrdersRead {
  return orders !== null && orders.connected !== null && orders.orders.every((order) => order.magic !== undefined && order.comment !== undefined)
}

/** Whole and connected (E-6's rule, §2.3): no order refused, the terminal on its broker after it read them. */
const wholeAndConnected = (orders: OrdersRead): boolean => orders.refused === 0 && orders.connected === true

/** MetaTrader's states of an order still active with nothing filled (PARTIAL is a fill: D-718). */
const ACTIVE: readonly DayOrder['state'][] = ['STARTED', 'PLACED', 'REQUEST_ADD', 'REQUEST_MODIFY', 'REQUEST_CANCEL']

/** The order's first deal in the read — "FILLED at its first deal" (D-718, the EA's `Filled`). */
function firstDealOf(ticket: string, deals: readonly Deal[]): Deal | null {
  const own = deals.filter((deal) => `ORDER:${String(deal.order)}` === ticket)
  return own.reduce<Deal | null>((first, deal) => (first === null || deal.broker_time_unix < first.broker_time_unix ? deal : first), null)
}

/** V3–V6 for one order of the read, or null (V10) when the read cannot say what it became. */
function foundOf(order: DayOrder, deals: readonly Deal[]): FoundShape | null {
  if (order.position_id !== null) {
    const first = firstDealOf(order.ticket, deals)
    return first === null ? null : { status: 'FILLED', position: `POSITION:${String(order.position_id)}`, endedBroker: brokerStampIso(first.broker_time_unix) }
  }
  if (ACTIVE.includes(order.state)) return { status: 'PLACED', position: null, endedBroker: null }
  if (order.done_unix === null) return null
  if (order.state === 'EXPIRED') return { status: 'EXPIRED', position: null, endedBroker: brokerStampIso(order.done_unix) }
  if (order.state === 'CANCELED' || order.state === 'REJECTED') return { status: 'REMOVED', position: null, endedBroker: brokerStampIso(order.done_unix) }
  return null
}

/** V9's belt: an opening deal of the request's symbol and side, of at most its lots, from just before its writing. */
function aFillOfItsNumbers(request: SettleRequest, deals: readonly Deal[]): boolean {
  return deals.some((deal) => sideOfDeal(deal.entry) === 'opening' && deal.symbol === request.symbol && deal.deal_type === request.side
    && deal.volume_lots_hundredths <= request.lotsHundredths && deal.broker_time_unix >= request.createdBrokerUnix - BELT_LEAD_SECONDS)
}

const NONE = (why: 'unread' | 'unmarked' | 'looking'): SettleVerdict => ({ verdict: 'none', why })

/**
 * **What the latest read says of a doubt** — the verdict table of the plan's §2.3, V1 to V10, in its order. A wrong "not
 * placed" is the one verdict that frees a send, so V9 asks for everything at once: a read a minute after the doubt, whole
 * and connected (read after the orders), the request's numbers known and no fill of them in the read.
 */
export function settleVerdictOf(row: Row, read: SettleRead | null, facts: SettleFacts): SettleVerdict {
  if (read === null || read.atMs <= Date.parse(row.updated_at)) return NONE('unread') // V1
  if (read.orders !== null && read.orders.login !== row.login) return NONE('unread') // another account's read (D-1103)
  const orders = read.orders
  if (!marksReadable(orders)) return NONE('unmarked') // V2
  const named = orders.orders.filter((order) => order.comment === commentOf(row.id))
  if (named.length > 1 || named.some((order) => !markOf(order, row.id, facts.magic))) return NONE('looking') // V8
  const [marked] = named
  if (marked === undefined) {
    const ready = read.atMs >= Date.parse(row.updated_at) + SETTLE_ABSENT_AFTER_MS && wholeAndConnected(orders)
    return ready && facts.request !== null && !aFillOfItsNumbers(facts.request, read.deals) ? { verdict: 'not-placed' } : NONE('looking') // V9 / V10
  }
  const card = facts.heldElsewhere.get(marked.ticket)
  if (card !== undefined) return { verdict: 'held', ticket: marked.ticket, card } // V7
  const found = foundOf(marked, read.deals)
  return found === null ? NONE('looking') : { verdict: 'found', ticket: marked.ticket, ...found } // V3–V6, else V10
}

/**
 * **An adopted order's end, by its ticket** (§2.4 item 3) — the EA does not track an order it was not told was placed, so
 * the journal follows it: a deal naming it, or its position, is a fill at its first deal; EXPIRED, CANCELED and REJECTED
 * are MetaTrader's own words at its own moment. Still waiting, or not in the read at all, ends nothing — an absence is
 * never judged here. Only from a read asked after the row last moved, of its own login; it needs neither the mark nor a
 * whole read: the ticket is the order's own, and what is said of it is said.
 */
export function followedEndOf(row: Pick<ExecutorOrder, 'login' | 'order_ticket' | 'updated_at'>, read: SettleRead | null): FoundEnd | null {
  const ticket = row.order_ticket
  if (ticket === null || read === null || read.orders === null || read.orders.login !== row.login || read.atMs <= Date.parse(row.updated_at)) return null
  const first = firstDealOf(ticket, read.deals)
  if (first !== null) return { status: 'FILLED', position: `POSITION:${String(first.position_id)}`, endedBroker: brokerStampIso(first.broker_time_unix) }
  const order = read.orders.orders.find((one) => one.ticket === ticket)
  const found = order === undefined ? null : foundOf(order, read.deals)
  return found === null || found.status === 'PLACED' ? null : found
}

/** A comment the EA writes: `H#` and a request's eight characters. */
const REQUEST_MARK = /^H#[0-9a-z]{8}$/u
/**
 * An order set up longer than this before the request was written is not its: the two stamps are two clocks' — MetaTrader's and
 * this machine's — and a minute is what the broker's clock is measured to (`broker-clock.ts`).
 */
export const NAMED_LEAD_SECONDS = 60

/**
 * **The order he named, as the read shows it** (D-1105; the plan's §2.5) — his «در متاتریدر هست» with its number; null when it
 * is not this plan's to take. In a read asked after the doubt, of the row's login; the request's own symbol and side (unknown:
 * none); nobody else's — no other live card's ticket, and, where the read carries the mark, no other request's comment and the
 * EA's magic (with no heartbeat, its own mark alone); never one older than the request (the deals read reaches back to the
 * account's opening); and never beside another order that carries this very request's mark: that one is the journal's to find. What it became is what the read shows (V3–V6), never what he says of it.
 */
export function candidateOf(row: Row, ticket: string, read: SettleRead | null, facts: SettleFacts): ({ readonly ticket: string } & FoundShape) | null {
  if (read === null || read.orders === null || read.orders.login !== row.login || read.atMs <= Date.parse(row.updated_at)) return null
  const { request, magic, heldElsewhere } = facts
  const order = read.orders.orders.find((one) => one.ticket === ticket)
  if (order === undefined || request === null || heldElsewhere.has(ticket)) return null
  if (order.symbol !== request.symbol || order.direction !== (request.side === 'BUY' ? 'LONG' : 'SHORT')) return null
  if (order.setup_unix < request.createdBrokerUnix - NAMED_LEAD_SECONDS) return null
  if (read.orders.orders.some((one) => one.ticket !== ticket && one.comment === commentOf(row.id))) return null
  const own = order.comment === commentOf(row.id)
  if (!own && order.comment !== undefined && REQUEST_MARK.test(order.comment)) return null
  if (order.magic !== undefined && !(magic === null ? own : order.magic === magic)) return null
  const found = foundOf(order, read.deals)
  return found === null ? null : { ticket, ...found }
}

/**
 * **S7 after "not placed": may this plan be sent again?** (§2.6; data-integrity-reviewer B1, Q2 = A) — pure on the read
 * itself, never on whether a pass has seen it: only a read asked strictly after the decision, whole and connected,
 * holding no order with the row's comment (of any magic). **A read that carries no mark fields** — a connector older
 * than EXEC-SENT-1, the simulator's terminal, or a judging that handed on no orders — falls back to DEALS-1's rule: any
 * read after the decision frees it (N4; never his release pairing, which restarts both from one commit).
 */
export function markFreeAfter(row: Pick<ExecutorOrder, 'id' | 'login' | 'settled_at'>, read: SettleRead | null): boolean {
  if (read === null || row.settled_at === null || read.atMs <= Date.parse(row.settled_at)) return false
  const orders = read.orders
  if (orders !== null && orders.login !== row.login) return false // another account's read (D-1103)
  if (!marksReadable(orders)) return true
  return wholeAndConnected(orders) && !markSeen(row, orders)
}
