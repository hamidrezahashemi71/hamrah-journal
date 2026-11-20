import { brokerClockOf } from '../../../shared/plan-cancel.ts'
import { formatScaled, parsePriceToScaled } from '../../../shared/price.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { ExecutorOrder } from '../../../shared/schemas/executor-order.ts'
import type { Words } from '../../app/locale/words.ts'
import type { ConditionsDraft } from '../plan-executor/conditions.ts'
import type en from './locale/en.ts'

/**
 * **The card's «لغو ساختاری» line, and what a live order does not carry** (PLAN-CANCEL-1A, his items 3 and 5) — pure.
 */
type Planned = Pick<Card, 'structural_cancel_price_scaled' | 'plan_expiry_broker_minute'>

const priceText = (scaled: number, scale: number | null): string => (scale === null ? String(scaled) : formatScaled(scaled, scale))

/** «لغو ساختاری: لمس 3560.00 · تا 13:00 بروکر» — or «ساعت انقضا: 13:00 بروکر» alone; null when the plan names neither. */
export function cancelLineOf(card: Planned, scale: number | null, words: Words<typeof en>): string | null {
  const level = card.structural_cancel_price_scaled
  const minute = card.plan_expiry_broker_minute
  if (level === null) return minute === null ? null : words.card.expiryOnly(brokerClockOf(minute))
  const line = words.card.line(priceText(level, scale))
  return minute === null ? line : `${line} · ${words.card.until(brokerClockOf(minute))}`
}

/** The live order of a plan — placed, no cancel written for it — or none (`ExecutorLine`'s own reading). */
const liveOf = (orders: readonly ExecutorOrder[]): ExecutorOrder | undefined => orders.find((order) => order.status === 'PLACED' && order.cancel_id === null)

/**
 * **What the live order does not carry of what the plan says** (his ruling of 13:32: "the card says the order does not
 * carry it and offers UX-11 item 11's one press") — the level as its cancel price, «ساعت انقضا» as its end — **only when
 * the plan was edited after the order was sent**: a value he changed in the send dialog on purpose is what the order
 * carries by his choice, not a thing to be told again (scope-warden). Null when it carries all of it, or nothing is live.
 * The draft is the plan's own values, for item 11's dialog to open on.
 */
export function mismatchOf(plan: Planned & Pick<Card, 'updated_at'>, orders: readonly ExecutorOrder[], scale: number | null, words: Words<typeof en>): { text: string; order: ExecutorOrder; draft: ConditionsDraft } | null {
  const order = liveOf(orders)
  if (order === undefined || Date.parse(plan.updated_at) <= Date.parse(order.created_at)) return null
  const level = plan.structural_cancel_price_scaled
  const minute = plan.plan_expiry_broker_minute
  const carried = order.cancel_price === null || scale === null ? null : parsePriceToScaled(order.cancel_price, scale)
  const parts = [
    level !== null && carried !== level ? words.summary.level(priceText(level, scale)) : null,
    minute !== null && order.expires_broker.slice(11, 16) !== brokerClockOf(minute) ? words.summary.expiry(brokerClockOf(minute)) : null,
  ].filter((part): part is string => part !== null)
  if (parts.length === 0) return null
  const draft: ConditionsDraft = {
    mode: 'until', minutes: null,
    until: minute === null ? order.expires_broker.slice(11, 16) : brokerClockOf(minute),
    price: level === null ? (order.cancel_price ?? '') : priceText(level, scale),
  }
  return { text: words.card.mismatch(parts.join(' · ')), order, draft }
}
