import { brokerStampIso } from '../../../shared/broker-clock.ts'
import { NEWS_LEAD_MINUTES } from '../../../shared/news/news-alerts.ts'
import { clockOf, newsOf, type NewsDay } from '../../../shared/news/news-days.ts'

/**
 * **A news day, as the page says it** (WRAP-2 item 2, D-565). Pure: the server's `NewsDay` in, figures out — each a
 * clock on his own time first, the broker's beside it.
 *
 * Only the releases that make it a news day are said (`newsOf`): a release he set aside does not mark the day.
 */
export interface NewsLine {
  readonly name: string
  readonly currency: string
  /** `HH:MM` on his clock. */
  readonly local: string
  /** `HH:MM` on the broker's. */
  readonly broker: string
  /** When to be flat or at breakeven — `NEWS_LEAD_MINUTES` before it, on his clock: the existing rule, advisory. */
  readonly flatBy: string
}

/** The day's releases as lines, in time order; empty for a day that is not a news day, or unknown. */
export function newsLines(day: NewsDay | undefined): readonly NewsLine[] {
  if (day === undefined) return []
  return newsOf(day).map((event) => ({
    name: event.name, currency: event.currency, local: clockOf(event.at), broker: brokerStampIso(event.at_broker_unix).slice(11, 16),
    flatBy: clockOf(shiftIso(event.at, -NEWS_LEAD_MINUTES)),
  }))
}

/**
 * The first release still ahead on his day `today` — its `HH:MM` — or null when none is. What the size's news row says
 * while the ±30-minute window is not yet open (item 2d), so the weight dropping later is no surprise.
 */
export function laterToday(day: NewsDay | undefined, today: string, nowMs: number): string | null {
  if (day === undefined) return null
  const next = newsOf(day).find((event) => event.at.slice(0, 10) === today && Date.parse(event.at) > nowMs)
  return next === undefined ? null : clockOf(next.at)
}

/** An ISO time with its own offset, moved by whole minutes and written again on that same offset. */
function shiftIso(iso: string, minutes: number): string {
  // The wall clock read as if it were UTC, moved, and written back the same way — `brokerStampIso` is that writer.
  return `${brokerStampIso(Date.parse(`${iso.slice(0, 19)}Z`) / 1000 + minutes * 60)}${iso.slice(19)}`
}
