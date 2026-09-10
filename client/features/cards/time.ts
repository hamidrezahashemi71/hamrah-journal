/**
 * The clock time a card shows, read off the stored string rather than through `Date`.
 *
 * `occurred_at` records a local moment together with its offset — `2026-09-09T23:30:00+03:30` is
 * "half past eleven at night, where he was". The digits in that string are the time he actually
 * wrote, so the digits are what the journal shows.
 *
 * Converting through `Date` would re-render it in whatever zone the machine happens to be in
 * now. A card logged at 23:30 in Tehran and reopened from London would read 20:00 — a time that
 * never happened to him, on a row filed under a day that says otherwise. Ordering is a different
 * question and does go through real instants (D-026); display is about what he wrote.
 */

import { nowIsoWithOffset } from '../../../shared/time.ts'

const CLOCK = /^\d{4}-\d{2}-\d{2}T(\d{2}):(\d{2})/

export function clockTime(occurredAt: string): string {
  const match = CLOCK.exec(occurredAt)
  if (match === null) return '--:--'
  return `${match[1] ?? ''}:${match[2] ?? ''}`
}

/** The trailing offset of an ISO instant: `+03:30`, `-04:00` or `Z`. */
const OFFSET = /(Z|[+-]\d{2}:\d{2})$/

/** `HH:MM` or `HH:MM:SS`, with real ranges — `25:00` is not a time. */
const TIME_FIELD = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/

/** The stored second, so an edit that does not touch the clock can put it back. */
const STORED_CLOCK = /T(\d{2}):(\d{2}):(\d{2})/

/** The calendar date an instant already carries. */
const STORED_DATE = /^(\d{4}-\d{2}-\d{2})T/

/**
 * This machine's current UTC offset, read from the one helper that writes it (D-022).
 *
 * `nowIsoWithOffset` always ends in `±HH:MM`, so the match cannot fail; the fallback is what
 * makes that a type rather than a comment.
 */
export function currentOffset(now: Date = new Date()): string {
  return OFFSET.exec(nowIsoWithOffset(now))?.[1] ?? '+00:00'
}

/**
 * The offset an instant carries, or this machine's if it carries none.
 *
 * Never nothing: a naive timestamp is unrecoverable later, which is why `IsoInstantSchema`
 * rejects one and why there is no code path here that can produce one.
 */
export function offsetOf(occurredAt: string, now: Date = new Date()): string {
  return OFFSET.exec(occurredAt)?.[1] ?? currentOffset(now)
}

/**
 * The instant a card is saved with (D-044).
 *
 * A plain `<input type="datetime-local">` cannot do this job: its value carries no offset, so
 * saving one either drops the offset or re-derives it by pushing the value through `Date` — which
 * re-renders the moment in whatever zone the machine is in now, the exact thing D-041 forbids.
 * So the instant is *reassembled* instead, from parts that are each known exactly.
 *
 * **`day` and `occurred_at` are two different questions and this keeps them independent.**
 * `day` is which tab the card is filed under; `occurred_at` is when it happened, and it alone
 * drives ordering (D-026) and the running balance (SPEC.md §4). So an existing card's instant
 * keeps its own date and only its clock digits are editable: re-filing a card must not restate
 * when it happened.
 *
 * That case is the whole reason the two columns exist. An entry written at 00:15 about the New
 * York close belongs on *yesterday's* tab, and it still happened after yesterday's 23:30 card.
 * Dating the instant from the tab would move it to 00:15 yesterday — before the card it
 * followed — and silently reorder the balance printed beside both. Caught by
 * `data-integrity-reviewer` on day 7.
 *
 * Seconds are the other subtle part. `<input type="time">` shows minutes, so a card stored at
 * `:45` would come back as `:00` after an edit that never touched the clock — moving the instant
 * backwards for the same reason. The stored second is kept while the minute is the one already
 * recorded, and a genuinely changed time starts a fresh minute at `:00`.
 *
 * @param day dates the instant of a NEW card. Ignored when `previous` exists — see above.
 * @param previous the card's existing `occurred_at`, or undefined when creating.
 */
export function composeOccurredAt(
  day: string,
  time: string,
  previous: string | undefined,
  now: Date = new Date(),
): string {
  const match = TIME_FIELD.exec(time.trim())
  if (match === null) {
    // The alternative to refusing is filing the card at midnight on a day nobody chose — a wrong
    // number, written silently. The field is `required`, so this is the belt to that brace.
    throw new Error(`Enter a time as HH:MM — got "${time}".`)
  }

  const [, hours = '', minutes = '', seconds] = match
  const offset = previous === undefined ? currentOffset(now) : offsetOf(previous, now)
  const date = previous === undefined ? day : (STORED_DATE.exec(previous)?.[1] ?? day)

  return `${date}T${hours}:${minutes}:${seconds ?? keptSeconds(previous, hours, minutes)}${offset}`
}

function keptSeconds(previous: string | undefined, hours: string, minutes: string): string {
  if (previous === undefined) return '00'
  const match = STORED_CLOCK.exec(previous)
  return match?.[1] === hours && match[2] === minutes ? (match[3] ?? '00') : '00'
}
