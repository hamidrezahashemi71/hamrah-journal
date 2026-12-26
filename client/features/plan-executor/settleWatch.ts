import { isNotPlaced, outcomeUnknown } from '../../../shared/executor/plan-orders.ts'
import { isLive, liveUntilMs, type ExecutorOrder } from '../../../shared/schemas/executor-order.ts'
import { faceKeyOf } from './cancelWatch.ts'

/**
 * **What the plan's line watches of a send MetaTrader answered unclearly** (EXEC-SENT-1, D-1106) — pure; `ExecutorLine` is the
 * clock and the reads, `useTurnUp` the toast.
 *
 * - **The line asks for the plan's orders itself** while one may be live, while one is a doubt, and while one recorded as not
 *   placed could still turn up (to its order's own end, `liveUntilMs` — the journal's last read of it, `due-reads.ts`).
 * - **An order that turns up is said once**, when this mount sees it go from not placed to waiting or filled; what a mount, a
 *   reload or a day switch finds is its baseline (law 2). One that had already ended unfilled is said by its line alone, as by
 *   the desktop window (D-1104).
 * - **Two of the plan's sends live at once** (the halves of a two-target one are one send, D-1239) — only a turn-up can make them — is a state, so it is a line: the window speaks at
 *   the turn-up alone, and a doubt found waiting beside another order draws none.
 */
export const watchedAt = (orders: readonly ExecutorOrder[], nowMs: number): boolean =>
  orders.some((one) => isLive(one.status) || outcomeUnknown(one) || (isNotPlaced(one) && nowMs < liveUntilMs(one)))

/** Everything the card reads of the plan's orders, every send of it: an earlier one can turn up under the newest. */
export const lineKeyOf = (orders: readonly ExecutorOrder[]): string => orders.map(faceKeyOf).join('|')

export function turnedUpOf(before: readonly ExecutorOrder[] | undefined, now: readonly ExecutorOrder[]): ExecutorOrder[] {
  if (before === undefined) return []
  return now.filter((one) => (one.status === 'PLACED' || one.status === 'FILLED') && before.some((was) => was.id === one.id && isNotPlaced(was)))
}

export const twoLive = (orders: readonly ExecutorOrder[]): boolean => new Set(orders.filter((one) => isLive(one.status)).map((one) => one.part_of ?? one.id)).size > 1

/**
 * **What the executor does not keep for an adopted order** (the plan's §2.7, string 9; data-integrity-reviewer's m4 on D-1104):
 * one found PLACED after a doubt is not followed by the EA — neither its price, nor, on a symbol whose time the broker does not
 * keep, its time; and past that time the journal's own day stop leaves it too (`isLiveAt`). His XAUUSD's time is the broker's.
 */
export type Unwatched = 'nothing' | 'price' | 'time'
export function unwatchedOf(order: ExecutorOrder): Unwatched {
  if (order.status !== 'PLACED' || order.doubt === null) return 'nothing'
  if (order.expiry_kind !== 'SPECIFIED') return 'time'
  return order.cancel_price === null ? 'nothing' : 'price'
}

const ARABIC_ZERO = 0x0660
const PERSIAN_ZERO = 0x06f0
const asLatin = (code: number): string =>
  String.fromCharCode(code >= PERSIAN_ZERO && code <= PERSIAN_ZERO + 9 ? code - PERSIAN_ZERO + 48 : code >= ARABIC_ZERO && code <= ARABIC_ZERO + 9 ? code - ARABIC_ZERO + 48 : code)

/** The order's number as he types or pastes it: digits only — a Persian keyboard's too — from its first that is not zero. */
export const ticketDigits = (text: string): string =>
  [...text].map((one) => asLatin(one.charCodeAt(0))).join('').replace(/[^0-9]/gu, '').replace(/^0+/u, '').slice(0, 19)
