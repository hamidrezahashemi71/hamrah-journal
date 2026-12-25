import { brokerClockOf } from '../../../shared/plan-cancel.ts'
import { decimalProblem, decimalsFor, formatScaled, parsePriceToScaled } from '../../../shared/price.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { SendConditions } from '../../../shared/schemas/exec-send.ts'

/**
 * **His cancel conditions as the send dialog holds them** (UX-10C, D-1016) — pure: what he typed, what the server is
 * asked, and what cannot be asked yet. Nothing is resolved here: «N minutes from now» and an HH:MM are resolved on the
 * server at the read and again at the send (data-integrity-reviewer's minor), so the dialog never sends a clock of
 * its own.
 *
 * - **Untouched, the time is today's rule** — the box shows the rule's minutes, and the server is asked nothing
 *   (S1: zero typed numbers on the main path; S2: «ارسال» stays one press).
 * - **The price is optional** and offered only on his journal (never the simulator's — scope-warden).
 */
export type TimeMode = 'minutes' | 'until'

export interface ConditionsDraft {
  readonly mode: TimeMode
  /** What he typed in the minutes box; null while untouched — today's rule. */
  readonly minutes: string | null
  /** What he typed as an HH:MM on the broker's clock; null while untouched. */
  readonly until: string | null
  /** His Bid level, as typed; '' for none. */
  readonly price: string
}

export const NO_CONDITIONS: ConditionsDraft = { mode: 'minutes', minutes: null, until: null, price: '' }

/**
 * **A live order's own conditions, as the change dialog opens on them** (UX-11 item 11, D-1036): its time as the HH:MM on
 * the broker's clock it ends at, its Bid level as the request carried it — what he edits, untouched until he types.
 */
export const draftOfOrder = (order: { readonly expires_broker: string; readonly cancel_price: string | null }): ConditionsDraft =>
  ({ mode: 'until', minutes: null, until: order.expires_broker.slice(11, 16), price: order.cancel_price ?? '' })

/**
 * **The plan's own conditions, as the send dialog opens on them** (PLAN-CANCEL-1A, his ruling of 13:43): «ساعت انقضا» as the
 * HH:MM on the broker's clock, its structural cancel as the Bid level — where his journal offers a price (never the
 * simulator's). Empty, today's defaults: the send + 60 min, no price. He may change or clear either; what the dialog sends
 * is what the order carries, and the plan's own fields are never rewritten by it.
 */
export function draftOfPlan(plan: Pick<Card, 'structural_cancel_price_scaled' | 'plan_expiry_broker_minute'>, priceScale: number | null, priceOffered: boolean): ConditionsDraft {
  const level = plan.structural_cancel_price_scaled
  const price = !priceOffered || level === null || priceScale === null ? '' : formatScaled(level, priceScale)
  const minute = plan.plan_expiry_broker_minute
  return minute === null ? { ...NO_CONDITIONS, price } : { mode: 'until', minutes: null, until: brokerClockOf(minute), price }
}

const MINUTES = /^[1-9]\d{0,3}$/
const BROKER_CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/

/** What the server is asked: the time he chose (none is today's rule) and his level (none is no price cancel). */
export function conditionsOf(draft: ConditionsDraft): SendConditions {
  const price = draft.price.trim()
  const minutes = draft.minutes?.trim() ?? ''
  const until = draft.until?.trim() ?? ''
  return {
    ...(draft.mode === 'minutes' && minutes !== '' ? { minutes } : {}),
    ...(draft.mode === 'until' && until !== '' ? { until } : {}),
    ...(price !== '' ? { cancel_price: price } : {}),
  }
}

/**
 * **Whether two drafts ask the same of a live order** — the time as text, which has one spelling (HH:MM), the level as the
 * price it reads to at the symbol's scale: «4160.5» over an order at 4160.50 is no change, and a press that changes nothing
 * would cancel the order to send its twin (the owner's YES, 2026-12-24). A level that does not read is compared as typed:
 * two texts that read to nothing are never one level.
 */
export function sameConditions(one: ConditionsDraft, other: ConditionsDraft, priceScale: number | null): boolean {
  const asked = (draft: ConditionsDraft): string => {
    const { cancel_price: price, ...time } = conditionsOf(draft)
    const reads = price !== undefined && priceScale !== null && decimalProblem(price, priceScale) === null
    return JSON.stringify([time, reads ? parsePriceToScaled(price, priceScale) : (price ?? null)])
  }
  return asked(one) === asked(other)
}

export type DraftProblem =
  | { readonly field: 'minutes' } | { readonly field: 'until' }
  | { readonly field: 'price'; readonly decimals: number }

/**
 * **What cannot be asked of the server as typed** — each a box's own error, so a typo is said under its box and never
 * read as a refusal. A price is checked at the plan symbol's own digits; a symbol with no definition cannot price one.
 */
export function draftProblems(draft: ConditionsDraft, priceScale: number | null): DraftProblem[] {
  const problems: DraftProblem[] = []
  if (draft.mode === 'minutes' && draft.minutes !== null && !MINUTES.test(draft.minutes.trim())) problems.push({ field: 'minutes' })
  if (draft.mode === 'until' && draft.until !== null && !BROKER_CLOCK.test(draft.until.trim())) problems.push({ field: 'until' })
  const price = draft.price.trim()
  if (price !== '' && (priceScale === null || decimalProblem(price, priceScale) !== null || !/[1-9]/.test(price))) {
    problems.push({ field: 'price', decimals: priceScale === null ? 0 : decimalsFor(priceScale) })
  }
  return problems
}
