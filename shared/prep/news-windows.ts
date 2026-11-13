import { DAY_SECONDS } from '../broker-day.ts'
import { isHigh, NEWS_BLOCK_MINUTES } from '../news/calendar.ts'
import type { NewsDay } from '../news/news-days.ts'

/**
 * **The day's no-order windows, from 5L-D's calendar** (PREP-1 item 2; MARKET_PREP step 0: «پنجره‌های ±۱۵ دقیقهٔ
 * ممنوع»). Pure.
 *
 * Each high-impact release on the account's currencies is a window of ±`NEWS_BLOCK_MINUTES` on the broker's clock — the
 * same fifteen minutes SIG-A's `news_blocked` and STATS-1B's buckets read (D-907), never a copy. Releases whose windows
 * overlap are one window, naming them all. A release he set aside («نادیده») is left out, as the badge and the alerts
 * leave it out (D-565); so is a medium one, which blocks nothing (`isHigh`, GREEN-4, D-985). A day the calendar does not cover whole is `null` — «نامعلوم», never "no news".
 */
export interface NewsWindow {
  readonly from_broker_unix: number
  readonly to_broker_unix: number
  readonly names: readonly string[]
}

export function newsWindowsOf(day: NewsDay): readonly NewsWindow[] | null {
  if (day.state === 'unknown') return null
  const half = NEWS_BLOCK_MINUTES * 60
  const windows: NewsWindow[] = []
  for (const event of day.events) {
    if (event.ignored || !isHigh(event)) continue
    const from = event.at_broker_unix - half
    const to = event.at_broker_unix + half
    const last = windows.at(-1)
    if (last !== undefined && from <= last.to_broker_unix) {
      windows[windows.length - 1] = { from_broker_unix: last.from_broker_unix, to_broker_unix: Math.max(last.to_broker_unix, to), names: last.names.includes(event.name) ? last.names : [...last.names, event.name] }
    } else {
      windows.push({ from_broker_unix: from, to_broker_unix: to, names: [event.name] })
    }
  }
  return windows
}

/** `HH:MM` of a broker time — the wall clock it encodes, so no zone is involved. */
export function brokerClockOf(brokerUnix: number): string {
  const minute = Math.floor((((brokerUnix % DAY_SECONDS) + DAY_SECONDS) % DAY_SECONDS) / 60)
  return `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`
}
