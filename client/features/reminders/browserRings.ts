import { ringsAt } from '../../../shared/reminders/schedule.ts'
import type { ReminderView } from '../../../shared/schemas/reminder.ts'

/**
 * **When the page shows a browser notification** (FIELD-1C, plan dialog Q2, D-588) — pure, so the rule is tested
 * without a browser.
 *
 * The server's pass is what rings (`server/reminders/pass.ts`): it stamps `fired_at` on every ring, a repeat's and a
 * snooze's too. The page **shows the rings it has not shown yet** — one notification per ring per browser, never two —
 * and only recent ones, so opening the journal at night does not replay the day. It reads the list again shortly after
 * the soonest time to come, by **one timer** (`nextReadIn`): not a poller, and nothing at all while no reminder waits.
 */

/** A ring older than this is not shown on opening the page: the brief's channel fires while the app is open. */
export const RECENT_RING_SECONDS = 5 * 60
/** After a time comes, the page reads again this much later: the server's 5 s tick rings it first. */
export const AFTER_DUE_MS = 6_000
/** The longest one timer waits before reading again — far below `setTimeout`'s 24.8-day limit. */
export const LONGEST_WAIT_MS = 6 * 60 * 60 * 1000

/** One ring of one reminder, as a key: the same reminder rung again (a repeat, a snooze) is another. */
export const ringKey = (view: ReminderView): string | null =>
  view.reminder.fired_at === null ? null : `${view.reminder.id}@${view.reminder.fired_at}`

/** The browser-channel rings of the last few minutes this browser has not shown. */
export function ringsToShow(list: readonly ReminderView[], now: Date, shown: ReadonlySet<string>): ReminderView[] {
  return list.filter((view) => {
    const key = ringKey(view)
    if (!view.reminder.channel_browser || key === null || shown.has(key) || view.reminder.fired_at === null) return false
    const age = (now.getTime() - Date.parse(view.reminder.fired_at)) / 1000
    return age >= 0 && age <= RECENT_RING_SECONDS
  })
}

/** How long until the page should read again — just after the soonest browser reminder's time — or null: none waits. */
export function nextReadIn(list: readonly ReminderView[], now: Date): number | null {
  const times = list
    .filter((view) => view.reminder.channel_browser && (view.reminder.status === 'pending' || view.reminder.status === 'snoozed'))
    .map((view) => Date.parse(ringsAt(view.reminder)))
  if (times.length === 0) return null
  const wait = Math.max(0, Math.min(...times) - now.getTime()) + AFTER_DUE_MS
  return Math.min(wait, LONGEST_WAIT_MS)
}
