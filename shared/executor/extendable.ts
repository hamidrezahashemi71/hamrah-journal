import { brokerDayOfUnix } from '../broker-day.ts'
import { brokerUnixOfStamp } from '../broker-clock.ts'
import type { Card } from '../schemas/card.ts'
import type { ExecutorOrder } from '../schemas/executor-order.ts'
import type { ClosureSource } from '../schemas/plan-closure.ts'
import { dayEndOf } from './day-gates.ts'
import { newestSendOf } from './order-pairs.ts'

/**
 * **May this expired plan be extended?** (SCAN-2, the plan's §3C) — pure, and one rule for the press and the route. Its
 * last send ended by MetaTrader's own time and nothing else ended it: no fill, no cancel of anyone's, not put aside by him, no order of
 * his own hand in its place, no either/or alternative filled instead, no touch seen of its structural cancel. The first condition that fails is the answer; null: it may.
 *
 * **It frees nothing.** The plan comes back with a new time, and his «ارسال» is judged by every gate as any other send.
 *
 * **A touch is only what the engine saw**: it stops watching a plan's level once an order of it holds a ticket
 * (`structural-gate.ts`), so a touch while the order lived, or since it ended, is not known here. The send dialog opens on the level
 * and refuses one the price is beyond; one it touched and came back from is his to see.
 *
 * What only the server can read — a deal the day holds of an order the EA called expired — is `extend.ts`'s, on top.
 */
export type NotExtendable = 'not-a-live-plan' | 'broker' | 'missed' | 'recorded' | 'withdrawn' | 'by-hand' | 'other-filled' | 'structural' | 'never-sent' | 'live' | 'filled' | 'cancelled' | 'not-expired' | 'not-today'

export interface ExtendFacts {
  readonly plan: Pick<Card, 'deleted_at' | 'mt5_ticket' | 'missed_at' | 'structural_cancel_price_scaled'>
  /** What closed it; null while it is still open (its fifteen minutes' grace). */
  readonly closure: ClosureSource | null
  /** A trade is recorded from it. */
  readonly recorded: boolean
  /** «دستی گذاشتم» stands: an order of his own may be in MetaTrader (the send's S7 refuses it too, D-1273). */
  readonly heldByHand: boolean
  /** An either/or alternative of it was filled: it would come back not taken, which the lapse rule never closes. */
  readonly otherFilled: boolean
  /** The level the engine saw touched; null when it saw none. */
  readonly touchedLevel: number | null
  /** Every order it ever had, newest first, as the ledger lists them. */
  readonly orders: readonly ExecutorOrder[]
  readonly brokerNow: number
}

export function whyNotExtendable({ plan, closure, recorded, heldByHand, otherFilled, touchedLevel, orders, brokerNow }: ExtendFacts): NotExtendable | null {
  if (plan.deleted_at !== null) return 'not-a-live-plan'
  if (plan.mt5_ticket !== null || closure === 'BROKER') return 'broker'
  if (plan.missed_at !== null) return 'missed'
  if (recorded) return 'recorded'
  if (closure === 'WITHDRAWN') return 'withdrawn'
  if (heldByHand) return 'by-hand'
  if (otherFilled) return 'other-filled'
  // A touch of a level he has since replaced is history. One he reopened after still refuses: «باز کردن دوباره» and a send are there.
  if (closure === 'STRUCTURAL' || (touchedLevel !== null && touchedLevel === plan.structural_cancel_price_scaled)) return 'structural'
  const { send } = newestSendOf(orders)
  if (send.length === 0) return 'never-sent'
  if (orders.some((order) => order.status === 'FILLED')) return 'filled'
  if (orders.some((order) => order.status === 'SENT' || order.status === 'PLACED')) return 'live'
  if (send.some((order) => order.cancel_id !== null)) return 'cancelled'
  if (!send.every((order) => order.status === 'EXPIRED')) return 'not-expired'
  return send.every((order) => brokerDayOfUnix(brokerUnixOfStamp(order.expires_broker)) === brokerDayOfUnix(brokerNow)) ? null : 'not-today'
}

/** An order written before its end was kept (0078) lived at most an hour. */
const OLD_SPAN_SECONDS = 60 * 60

/**
 * **The time the box opens on**: as far from now as the old end was from its send, never past the broker day's last minute for an
 * order. A broker unix on a whole minute; null when the day has no room left.
 */
export function proposedEnd(order: Pick<ExecutorOrder, 'created_at' | 'expires_at'>, brokerNow: number): number | null {
  const last = dayEndOf(brokerNow)
  if (last === null) return null
  const span = order.expires_at === null ? OLD_SPAN_SECONDS : Math.round((Date.parse(order.expires_at) - Date.parse(order.created_at)) / 1000)
  return Math.floor(Math.min(brokerNow + span, last) / 60) * 60
}
