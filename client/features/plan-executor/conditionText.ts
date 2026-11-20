import { brokerStampIso } from '../../../shared/broker-clock.ts'
import { watchesPrice, type ConditionReason } from '../../../shared/executor/cancel-conditions.ts'
import type { ExpiryKind } from '../../../shared/executor/expiry-report.ts'
import type { LifeWarning } from '../../../shared/executor/life-warnings.ts'
import type { CancelWhen, Heartbeat } from '../../../shared/executor/protocol.ts'
import { HEARTBEAT_FRESH_MS } from '../../../shared/executor/send-gates.ts'
import type { ExecutorOrder } from '../../../shared/schemas/executor-order.ts'
import type en from './locale/en.ts'

/**
 * **His cancel conditions, in words** (UX-10C, D-1016) — pure: the server judged every row and the EA reported how the
 * time is kept; this only words them. Prices arrive as a formatter at the plan symbol's digits; clocks are the
 * broker's, said as such («… بروکر»), as every executor line is.
 */
type Words = typeof en

const brokerClockOfUnix = (unix: number): string => brokerStampIso(unix).slice(11, 16)

/** «Bid ≥ 4160.00» — the side and the level, as the EA compares them (his Q1 of UX-10: the Bid, as the chart draws). */
export const ruleText = (when: CancelWhen, price: string, words: Words): string => words.conditions.rule[when](price)

/** How the time is kept for this order — the broker's own, the EA's with the day's end behind it, the EA's alone, or not known. */
export const kindText = (expiry: ExpiryKind | null, words: Words): string => (expiry === null ? words.conditions.kind.unknown : words.conditions.kind[expiry])

export function conditionText(reason: ConditionReason, words: Words, price: (scaled: number) => string): string {
  const rows = words.conditions.rows
  switch (reason.key) {
    case 'time-ok': return rows.timeOk(brokerClockOfUnix(reason.expires_broker_unix), reason.minutes)
    case 'time-before-now': return rows.timeBeforeNow(reason.clock)
    case 'time-too-soon': return rows.timeTooSoon(reason.min_minutes)
    case 'time-after-day': return rows.timeAfterDay(brokerClockOfUnix(reason.day_end_broker_unix))
    case 'time-near-rollover': return words.gates.nearRollover
    case 'time-no-clock': return rows.timeNoClock
    case 'price-ok': return rows.priceOk(ruleText(reason.when, price(reason.level_scaled), words))
    case 'price-ea-old': return rows.priceEaOld(reason.version)
    case 'price-ea-off': return rows.priceEaOff
    case 'price-no-bid': return rows.priceNoBid
    case 'price-at-bid': return rows.priceAtBid(price(reason.level_scaled))
    // §130 Q1 (APPROVED 2026-11-20): one sentence for both — the level is on the entry's side either way.
    case 'price-dead':
    case 'price-beyond': return rows.priceSide
    case 'price-side-moved': return rows.priceSideMoved(price(reason.level_scaled))
    case 'kind': return kindText(reason.kind, words)
  }
}

/** «HH:MM» of a minute of his day — R7's allowed hours are his clock, never the broker's. */
const localClockOfMinute = (minute: number): string => `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`

/** What the order's life runs into (UX-11A2 item 6): a ⚠ line each, never a refusal. */
export function warningText(warning: LifeWarning, words: Words): string {
  const said = words.conditions.warn
  if (warning.key === 'life-hours') return said.hours(localClockOfMinute(warning.to_minute))
  return said.news(warning.windows.map((window) => said.newsWindow(brokerClockOfUnix(window.from_broker_unix), brokerClockOfUnix(window.to_broker_unix), window.names.join(', '))).join(' · '))
}

/**
 * **Is a live order's price being watched?** (M3) — an order sent with a level, still in MetaTrader, needs an EA of
 * 1.02 or later running. Null when there is nothing to say: no level, or the order is no longer placed. Read from the
 * EA's heartbeat as Settings shows it, with its age.
 */
export type PriceWatch = { readonly state: 'old'; readonly version: string } | { readonly state: 'off' }

export function priceWatchOf(order: Pick<ExecutorOrder, 'status' | 'cancel_price'>, heartbeat: (Heartbeat & { readonly age_ms: number }) | null): PriceWatch | null {
  if (order.status !== 'PLACED' || order.cancel_price === null) return null
  if (heartbeat === null || heartbeat.age_ms > HEARTBEAT_FRESH_MS) return { state: 'off' }
  return watchesPrice(heartbeat.version) ? null : { state: 'old', version: heartbeat.version }
}

export const watchText = (watch: PriceWatch, words: Words): string =>
  watch.state === 'off' ? words.card.notWatchedOff : words.card.notWatchedOld(watch.version)
