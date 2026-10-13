import { brokerDayOfUnix, brokerNowUnix } from '../../../shared/broker-day.ts'
import type { Unavailable } from '../../../shared/reconcile/reconcile.ts'
import type { ReviewRefusal } from '../../../shared/schemas/day-review.ts'

/** What a review may be written on: the two balances found equal, to the cent. */
export interface ReviewGranted {
  readonly journal_minor: number
  readonly mt5_minor: number
}

/**
 * The two balances, read now — what the gate needs of a reconciliation and no more: on a difference it asks for no
 * causes, so it never reads the account's history (`readBalances`).
 */
export type Balances =
  | { readonly state: 'unavailable'; readonly unavailable: Unavailable }
  | { readonly state: 'reconciled'; readonly journal_minor: number; readonly mt5_minor: number }
  | { readonly state: 'differs'; readonly journal_minor: number; readonly mt5_minor: number; readonly difference_minor: number }

/**
 * Whether the broker's day of this date is over: the broker's own date, now, is a later one. Null when the journal
 * holds no measurement of the broker's clock for this login — then it cannot be said, and is not assumed.
 */
export function dayEnded(day: string, now: Date, brokerOffsetMinutes: number | null): boolean | null {
  return brokerOffsetMinutes === null ? null : brokerDayOfUnix(brokerNowUnix(now, brokerOffsetMinutes)) > day
}

export type ReviewGate = { readonly offered: true; readonly reconciled: ReviewGranted } | { readonly offered: false; readonly refusal: ReviewRefusal }

/**
 * **A review is offered only for a closed broker day that is reconciled** (owner's ruling, 2026-10-13, D-541).
 * Otherwise the reason is shown and nothing is written — the same function judges the preview and the save.
 *
 * - **Closed** is the broker's calendar, not his: the day reviewed is the tab, and it is over once the broker's own
 *   date has moved past it. The broker's "now" is his clock plus the offset the journal has measured for this login
 *   (`clockBasis`) — `brokerOffsetMinutes` is that measurement, or null when there is none, and then the day cannot be
 *   said to have ended. Tehran is ahead of the broker, so by then the tab is complete.
 * - **Reconciled** is the journal's balance equal to MetaTrader's, read now (`reconciliation.ts`). It is a fact about
 *   the account today, not about the day reviewed — so both balances are frozen in the snapshot with the instant.
 *   A terminal that cannot be read is not a difference of zero: never a false yes.
 *
 * The day's end is judged first: on today's tab "the day has not ended" is the answer, whatever MetaTrader says.
 */
export function reviewGate(day: string, now: Date, brokerOffsetMinutes: number | null, reconciliation: Balances): ReviewGate {
  if (dayEnded(day, now, brokerOffsetMinutes) === false) return { offered: false, refusal: { reason: 'day-not-ended' } }
  if (reconciliation.state === 'unavailable') {
    const { unavailable } = reconciliation
    const detail = unavailable.reason === 'binding' ? unavailable.binding : unavailable.reason
    return { offered: false, refusal: { reason: 'cannot-reconcile', detail } }
  }
  if (brokerOffsetMinutes === null) return { offered: false, refusal: { reason: 'clock-unknown' } }
  if (reconciliation.state === 'differs') return { offered: false, refusal: { reason: 'not-reconciled', difference_minor: reconciliation.difference_minor } }
  return { offered: true, reconciled: { journal_minor: reconciliation.journal_minor, mt5_minor: reconciliation.mt5_minor } }
}
