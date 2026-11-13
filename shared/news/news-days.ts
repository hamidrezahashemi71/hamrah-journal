import { brokerMidnight, DAY_SECONDS } from '../broker-day.ts'
import { isHigh, type CalendarEvent, type Importance } from './calendar.ts'

/**
 * **Which broker days are news days, and with what** (WRAP-2 item 2, owner 2026-10-14, D-565). Pure.
 *
 * A day is a news day when the calendar holds at least one high-impact release on it on one of the account's
 * currencies. The answer for a day is one of two, never a guess between them:
 * - `unknown` — no calendar, no measured broker clock, or **a day the file does not cover whole**: a release outside
 *   the range the EA read is simply not in the file, so its absence says nothing. The page shows no badge.
 * - `known` — every release of the day on his currencies, each with its time on his own clock, and whether he set it
 *   aside («نادیده»). Set aside, a release stays listed for the weight (w_news counts it — that is about the size,
 *   `calendar.ts`) but does not make the day a news day: the badge, the strip and the review leave it out, as the
 *   alerts do.
 */
export interface NewsDayEvent {
  readonly value_id: string
  readonly name: string
  readonly code: string
  readonly currency: string
  /** On the broker's clock, as the calendar file says it. */
  readonly at_broker_unix: number
  /** The same instant on his clock, ISO-8601 with his offset — what every time in the journal is. */
  readonly at: string
  readonly ignored: boolean
  /** `HIGH` or `MEDIUM` (GREEN-4, D-984) — only a high one makes a news day; the news line marks both. */
  readonly importance: Importance
}

export type NewsDay = { readonly state: 'unknown' } | { readonly state: 'known'; readonly events: readonly NewsDayEvent[] }

export const UNKNOWN_NEWS_DAY: NewsDay = { state: 'unknown' }

/** What of a calendar file this reads: its range and its releases. */
export interface CalendarCoverage {
  readonly from_unix: number
  readonly to_unix: number
  readonly events: readonly CalendarEvent[]
}

export function newsDays(input: {
  readonly calendar: CalendarCoverage | null
  /** The account's calendar currencies (`currenciesOf` over its instruments). */
  readonly currencies: ReadonlySet<string>
  /** The releases he set aside, by `value_id`. */
  readonly ignored: ReadonlySet<string>
  readonly days: readonly string[]
  /** The broker's clock minus UTC, in minutes, as measured; null when it never was. */
  readonly offsetMinutes: number | null
  /** An instant as ISO-8601 with his offset — `nowIsoWithOffset`, passed in so this stays pure. */
  readonly localIso: (instant: Date) => string
}): Record<string, NewsDay> {
  const { calendar, offsetMinutes } = input
  const answer: Record<string, NewsDay> = {}
  for (const day of input.days) {
    const start = brokerMidnight(day)
    const end = start + DAY_SECONDS
    if (calendar === null || offsetMinutes === null || start < calendar.from_unix || end - 1 > calendar.to_unix) {
      answer[day] = UNKNOWN_NEWS_DAY
      continue
    }
    const events = calendar.events
      .filter((event) => event.at_unix >= start && event.at_unix < end && input.currencies.has(event.currency))
      .sort((a, b) => a.at_unix - b.at_unix || (a.value_id < b.value_id ? -1 : 1))
      .map((event): NewsDayEvent => ({
        value_id: event.value_id, name: nameOf(event), code: event.code, currency: event.currency,
        at_broker_unix: event.at_unix, at: input.localIso(new Date((event.at_unix - offsetMinutes * 60) * 1000)), ignored: input.ignored.has(event.value_id),
        importance: event.importance,
      }))
    answer[day] = { state: 'known', events }
  }
  return answer
}

/**
 * A release's name: the terminal's, or its event code when the EA dropped a name in another script — and when both are
 * empty, its id, so a frozen review (whose name may not be empty) is never refused over a calendar line.
 */
function nameOf(event: Pick<CalendarEvent, 'name' | 'code' | 'value_id'>): string {
  if (event.name !== '') return event.name
  return event.code !== '' ? event.code : `release ${event.value_id}`
}

/**
 * The releases that make the day a news day: on his currencies, not set aside, **high-impact** (GREEN-4, D-985) — what
 * the badge, the edges, the review, day.md, the AI packs, the routine and the weight's "later today" read. Empty for
 * an unknown day.
 */
export function newsOf(day: NewsDay): readonly NewsDayEvent[] {
  return day.state === 'known' ? day.events.filter((event) => !event.ignored && isHigh(event)) : []
}

/**
 * **Every release the day's news line names** (UX-8 A7, GREEN-4): not set aside, high and medium alike — a medium one
 * is drawn hollow there and acts nowhere else (`newsOf`). Empty for an unknown day.
 */
export function newsLineOf(day: NewsDay): readonly NewsDayEvent[] {
  return day.state === 'known' ? day.events.filter((event) => !event.ignored) : []
}

/** `HH:MM` of an ISO instant on its own offset — his clock, as `at` carries it. */
export const clockOf = (iso: string): string => iso.slice(11, 16)
