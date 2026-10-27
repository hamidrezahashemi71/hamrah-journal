import { brokerStampIso } from '../../../shared/broker-clock.ts'
import { NEWS_LEAD_MINUTES, NEWS_WINDOW_AFTER_MINUTES } from '../../../shared/news/news-alerts.ts'
import { clockOf, newsOf, type NewsDay, type NewsDayEvent } from '../../../shared/news/news-days.ts'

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
  return newsOf(day).map(lineOf)
}

const lineOf = (event: NewsDayEvent): NewsLine => ({
  name: event.name, currency: event.currency, local: clockOf(event.at), broker: brokerStampIso(event.at_broker_unix).slice(11, 16),
  flatBy: clockOf(shiftIso(event.at, -NEWS_LEAD_MINUTES)),
})

/** Releases at one minute on his clock, said on one line. */
export interface NewsGroup {
  readonly local: string
  readonly names: readonly string[]
  /** Its minute has come: a release at exactly now is under way, not ahead. */
  readonly past: boolean
}

/**
 * **«برنامهٔ خبر», collapsed and open** (BUG-1, D-568). Collapsed it is `next` — the first release still ahead, in full —
 * and a toggle for the `others`; open, every release grouped by its minute, past ones muted. When every release has
 * passed it is the last one, muted, and nothing to open. Null on a day with none. Pure: `nowMs` is the caller's.
 */
export interface NewsPlanView {
  readonly next: NewsLine & { readonly past: boolean }
  readonly others: number
  readonly groups: readonly NewsGroup[]
  /** How long until the next release — or that one was just released (WRAP-3-LIVE item 2, D-763). */
  readonly countdown: Countdown
}

/**
 * **The news line's countdown** (WRAP-3-LIVE item 2): «8 دقیقه دیگر» to the next release, in whole minutes rounded up —
 * the minute it is in has not passed — and «در پنجره» for the 15 minutes after a release (R23's window after,
 * `NEWS_WINDOW_AFTER_MINUTES`): the market is still moving on it. Null once the day's last window has closed.
 */
export type Countdown = { readonly state: 'ahead'; readonly minutes: number } | { readonly state: 'window' } | null

const MINUTE_MS = 60_000

function countdownOf(events: readonly NewsDayEvent[], nowMs: number): Countdown {
  const released = (event: NewsDayEvent): number => nowMs - Date.parse(event.at)
  if (events.some((event) => released(event) >= 0 && released(event) < NEWS_WINDOW_AFTER_MINUTES * MINUTE_MS)) return { state: 'window' }
  const ahead = events.find((event) => released(event) < 0)
  return ahead === undefined ? null : { state: 'ahead', minutes: Math.ceil(-released(ahead) / MINUTE_MS) }
}

export function newsPlan(day: NewsDay | undefined, nowMs: number): NewsPlanView | null {
  const events = day === undefined ? [] : newsOf(day)
  const last = events.at(-1)
  if (last === undefined) return null
  const isPast = (event: NewsDayEvent): boolean => Date.parse(event.at) <= nowMs
  const ahead = events.find((event) => !isPast(event))
  const countdown = countdownOf(events, nowMs)
  if (ahead === undefined) return { next: { ...lineOf(last), past: true }, others: 0, groups: [], countdown }

  const groups: { minute: string; local: string; names: string[]; past: boolean }[] = []
  for (const event of events) {
    // The date stays in the key, so the same HH:MM on two of his dates never merges.
    const minute = event.at.slice(0, 16)
    const group = groups.at(-1)
    if (group?.minute === minute) group.names.push(event.name)
    else groups.push({ minute, local: clockOf(event.at), names: [event.name], past: isPast(event) })
  }
  return { next: { ...lineOf(ahead), past: false }, others: events.length - 1, groups: groups.map(({ local, names, past }) => ({ local, names, past })), countdown }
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
