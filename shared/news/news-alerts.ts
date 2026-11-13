import type { Alert, Fired } from '../live-guard/facts.ts'
import { hasFired } from '../live-guard/facts.ts'
import { isHigh, type CalendarEvent } from './calendar.ts'

/**
 * **R22 and R23 — a high-impact release on a currency this account trades** (5L-D, owner's brief 2026-10-14, D-550).
 * Pure: the calendar, the account's currencies and the broker's "now" in; the alerts to store out.
 *
 * - **R22, level 2** (the toast and his phone): fifteen minutes before, and again five minutes before. Step 15, then
 *   step 5. A journal that starts inside the last five minutes says only the later one — the earlier is no longer true.
 * - **R23, level 1**: the news window, from fifteen minutes before to fifteen after — one line on the day view, stored
 *   once when the window is first seen open.
 * - **An event he marked «نادیده» fires neither** (`ignored`, by occurrence).
 * - **A medium release fires neither** (`isHigh`, GREEN-4, D-985): it is on the news line, and nothing more.
 * - Both are stored like every alert, so the day review's alert block and the AI export carry them with no change.
 *
 * His 2026-10-14 brief sets R22 at level 2 both times; the spec's older "level 3 if a position is open five minutes
 * before" is not built (D-550).
 */
export const NEWS_LEAD_MINUTES = 15
export const NEWS_LAST_CALL_MINUTES = 5
export const NEWS_WINDOW_AFTER_MINUTES = 15

const MINUTE = 60

/** What R22 and R23 are about: one release, by its occurrence id. */
export const newsSubject = (event: Pick<CalendarEvent, 'value_id'>): string => `NEWS:${event.value_id}`

/** `NEWS:123` → `123`; null for a subject that is not a release's. */
export const valueIdOfSubject = (subject: string): string | null => (subject.startsWith('NEWS:') ? subject.slice('NEWS:'.length) : null)

export function newsAlerts({ events, currencies, brokerNow, ignored, fired }: {
  events: readonly CalendarEvent[]
  currencies: ReadonlySet<string>
  brokerNow: number
  /** The occurrences he marked «نادیده». */
  ignored: ReadonlySet<string>
  fired: readonly Fired[]
}): Alert[] {
  const alerts: Alert[] = []
  for (const event of events) {
    if (!isHigh(event) || !currencies.has(event.currency) || ignored.has(event.value_id)) continue
    const subject = newsSubject(event)
    const minutesLeft = (event.at_unix - brokerNow) / MINUTE
    const measured = { currency: event.currency, event: event.name === '' ? event.code : event.name, at_broker_unix: event.at_unix }

    const step = minutesLeft <= 0 ? null : minutesLeft <= NEWS_LAST_CALL_MINUTES ? NEWS_LAST_CALL_MINUTES : minutesLeft <= NEWS_LEAD_MINUTES ? NEWS_LEAD_MINUTES : null
    if (step !== null && !hasFired(fired, 'R22', subject, step)) alerts.push({ rule: 'R22', level: 2, subject, step, measured })

    const open = minutesLeft <= NEWS_LEAD_MINUTES && minutesLeft > -NEWS_WINDOW_AFTER_MINUTES
    if (open && !hasFired(fired, 'R23', subject, 0)) alerts.push({ rule: 'R23', level: 1, subject, step: 0, measured })
  }
  return alerts
}
