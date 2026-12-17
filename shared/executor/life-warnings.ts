import { localMinuteOf, withinHours } from '../live-guard/r6-r7-openings.ts'
import type { NewsWindow } from '../prep/news-windows.ts'

/**
 * **What his order's life runs into — said, never refused** (UX-11A2 item 6; the addition accepted with his ruling of
 * 2026-11-19 12:33, D-1034). Pure. Since the cancel time is his up to the broker day's end, an order he gives hours may
 * still be waiting when a high-impact release comes out, or after the hours he allows himself (R7). The send dialog says
 * each in one ⚠ line and «ارسال» stays open: a warning, never a gate (C7 — execution gates are S1–S10 and the conditions).
 *
 * - **News**: the order's life — now to its end, both on the broker's clock — overlaps a window of the day
 *   (`newsWindowsOf`: ±15 min around each high-impact release on the symbol's currencies, the ones he set aside left
 *   out). Every window it crosses, in the day's order. **No calendar, no row** (scope-warden's cut): `null` news says
 *   nothing, as an unknown day draws no badge.
 * - **Hours**: R7 is on, now is inside his allowed hours, and some minute of the life is not — the life runs past them.
 *   Now outside is S6's ✖ already, so it is not said twice. A window across midnight is `withinHours`' own.
 */
export interface LifeFacts {
  readonly news: readonly NewsWindow[] | null
  readonly hours: {
    readonly from_minute: number
    readonly to_minute: number
    readonly brokerOffsetMinutes: number
    readonly localOffsetMinutes: number
  } | null
}

export type LifeWarning =
  | { readonly key: 'life-news'; readonly windows: readonly NewsWindow[] }
  | { readonly key: 'life-hours'; readonly to_minute: number }

const MINUTES_PER_DAY = 24 * 60

export function lifeWarnings(brokerNowUnix: number, expiryUnix: number, facts: LifeFacts): LifeWarning[] {
  const warnings: LifeWarning[] = []
  const crossed = (facts.news ?? []).filter((window) => window.from_broker_unix < expiryUnix && window.to_broker_unix > brokerNowUnix)
  if (crossed.length > 0) warnings.push({ key: 'life-news', windows: crossed })
  const hours = facts.hours
  if (hours !== null && runsPastHours(brokerNowUnix, expiryUnix, hours)) warnings.push({ key: 'life-hours', to_minute: hours.to_minute })
  return warnings
}

/** Inside his hours now, and not at some minute before the order's end — every minute of the life looked at, at most a day's. */
function runsPastHours(brokerNowUnix: number, expiryUnix: number, hours: NonNullable<LifeFacts['hours']>): boolean {
  const start = localMinuteOf(brokerNowUnix, hours.brokerOffsetMinutes, hours.localOffsetMinutes)
  if (!withinHours(start, hours.from_minute, hours.to_minute)) return false
  const life = Math.min(MINUTES_PER_DAY, Math.ceil((expiryUnix - brokerNowUnix) / 60))
  for (let step = 1; step < life; step += 1) {
    if (!withinHours((start + step) % MINUTES_PER_DAY, hours.from_minute, hours.to_minute)) return true
  }
  return false
}
