/**
 * **The instant a pasted card gets: the source's clock time, on the day it is pasted to** (UX-4, owner's ruling
 * 2026-10-12, D-467).
 *
 * String surgery on the ISO instant, never a `Date`: the source's time **and its offset, as written**, behind the
 * target day's digits. `23:30:00+03:30` copied to `2026-10-14` is `2026-10-14T23:30:00+03:30` — the clock he read
 * when he wrote it, on the tab he pasted it to. A conversion through `Date` would re-express the time in whatever
 * zone the process runs in, and between midnight and 03:30 Tehran that moves the card to the day before (rule 3).
 *
 * `day` and `occurred_at` stay independent (§6's date banner): this does not derive one from the other, it composes a
 * new instant from two things he chose — the tab, and the time already on the card. It stays editable afterwards.
 */
const INSTANT = /^\d{4}-\d{2}-\d{2}(T.+)$/
const DAY = /^\d{4}-\d{2}-\d{2}$/

export function occurredAtOn(day: string, sourceOccurredAt: string): string {
  const clock = INSTANT.exec(sourceOccurredAt)?.[1]
  if (clock === undefined || !DAY.test(day)) {
    throw new Error(`expected a day and an ISO instant — got "${day}" and "${sourceOccurredAt}"`)
  }
  return `${day}${clock}`
}
