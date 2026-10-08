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

import { localDay, nowIsoWithOffset } from '../../../shared/time.ts'

const CLOCK = /^\d{4}-\d{2}-\d{2}T(\d{2}):(\d{2})/

export function clockTime(occurredAt: string): string {
  const match = CLOCK.exec(occurredAt)
  if (match === null) return '--:--'
  return `${match[1] ?? ''}:${match[2] ?? ''}`
}

const CLOCK_SECONDS = /^\d{4}-\d{2}-\d{2}T(\d{2}:\d{2}:\d{2})/

/**
 * **The clock time to the second** (day 23B-1, D-325) — for the day sync's preview, where two deals six seconds apart
 * must not read as one. Off the stored string like `clockTime`; works on an instant and on the broker's own stamp,
 * which carries no offset.
 */
export function clockTimeSeconds(stamp: string): string {
  return CLOCK_SECONDS.exec(stamp)?.[1] ?? '--:--:--'
}

/**
 * **The one source of "now" for the time field** (UX rule 3) — what a new card opens with, and what the Now
 * button puts back (14c, D-211). One function, so the two cannot disagree about which clock or which shape: it is
 * the browser's, which is the Windows clock, and it is `HH:MM`, which `normaliseTimeInput` leaves as it is.
 */
export function clockNow(now: Date = new Date()): string {
  return clockTime(nowIsoWithOffset(now))
}

/**
 * The clock now — **only if the instant being written would be now**, otherwise `null`.
 *
 * The time box holds a clock time and nothing else; its date comes from `date` and its offset from `previous`
 * (`composeOccurredAt`). So there are two ways today's clock can build a moment that never happened, and both
 * answer `null` — the button is then not offered (absence over a guess):
 *
 * - **another date**: today's clock on yesterday's date is a day away from the real moment;
 * - **another offset**: an edited card keeps the offset it was written with, so on a card written under `-04:00`
 *   this machine's `+03:30` digits would be stamped `-04:00` — seven and a half hours away (`data-integrity-reviewer`, 14c).
 *
 * It never returns a date and never changes one: the tab is his decision (D-024, D-026, D-045).
 *
 * @param previous the card's stored instant on an edit, `undefined` on a new card (which takes this machine's offset).
 */
export function clockNowOn(date: string, previous: string | undefined, now: Date = new Date()): string | null {
  if (localDay(now) !== date) return null
  if (previous !== undefined && offsetOf(previous, now) !== currentOffset(now)) return null
  return clockNow(now)
}

/** The trailing offset of an ISO instant: `+03:30`, `-04:00` or `Z`. */
const OFFSET = /(Z|[+-]\d{2}:\d{2})$/

/** `HH:MM` or `HH:MM:SS`, with real ranges — `25:00` is not a time. */
const TIME_FIELD = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/

/** `9:30` — a single-digit hour, which `TIME_FIELD` rightly refuses and a person rightly types. */
const LOOSE_CLOCK = /^(\d{1,2}):([0-5]\d)$/

/** `1430` or `930` — the clock with no separator, which is how it is typed when typing fast. */
const BARE_DIGITS = /^\d{3,4}$/

/**
 * What a person typed, turned into the `HH:MM` the rest of this module requires.
 *
 * **This exists because Part 2 §12 cost us a control that was doing real work.** The time field was
 * `<input type="time">`, which normalised `9:30` to `09:30` itself — and which cannot be made to
 * show 24-hour time, because it takes that from the browser's UI locale and no attribute overrides
 * it. A text input is the only way to satisfy "no AM/PM in any input", so the normalising has to be
 * done here instead. Without it `composeOccurredAt` would assemble `…T9:30:00+03:30`, which
 * `IsoInstantSchema` refuses — so a single-digit hour would have become a refused save.
 *
 * `1430` is the other half, and it is a speed gain rather than a restoration: four keystrokes and no
 * reach for the colon, on the field he fills on every card (UX rule 2).
 *
 * **Anything it does not recognise is returned untouched**, deliberately. Guessing at `7:5` would
 * mean choosing between 07:05 and 07:50 on his behalf, and a wrong time written silently is exactly
 * what D-026 and D-045 were each about. Unrecognised text falls through to `composeOccurredAt`,
 * which refuses it out loud and names what it got.
 */
export function normaliseTimeInput(raw: string): string {
  const trimmed = raw.trim()

  // Already exactly what is wanted — including the `HH:MM:SS` form, which carries a stored second
  // that must survive (D-044). Checked first so normalising can never disturb a valid value.
  if (TIME_FIELD.test(trimmed)) return trimmed

  const loose = LOOSE_CLOCK.exec(trimmed)
  if (loose !== null) {
    const hours = Number(loose[1])
    return hours <= 23 ? `${String(hours).padStart(2, '0')}:${loose[2] ?? ''}` : trimmed
  }

  if (BARE_DIGITS.test(trimmed)) {
    const padded = trimmed.padStart(4, '0')
    const hours = padded.slice(0, 2)
    const minutes = padded.slice(2)
    if (Number(hours) <= 23 && Number(minutes) <= 59) return `${hours}:${minutes}`
  }

  return trimmed
}

/** The stored second, so an edit that does not touch the clock can put it back. */
const STORED_CLOCK = /T(\d{2}):(\d{2}):(\d{2})/

/** The calendar date an instant already carries. */
const STORED_DATE = /^(\d{4}-\d{2}-\d{2})T/

/**
 * The calendar date an instant records — the digits in the string, not what a conversion would
 * make of them (D-041). `2026-09-10T00:15+03:30` happened on the 10th, wherever it is read.
 */
export function instantDateOf(occurredAt: string, fallback: string): string {
  return STORED_DATE.exec(occurredAt)?.[1] ?? fallback
}

/**
 * Whether a card is filed under a day other than the one it happened on.
 *
 * **Not an error.** The New York close is exactly this and is correct: an entry written at 00:15
 * about yesterday's session belongs on yesterday's tab. It is worth showing, though — a card
 * ordered by a date nothing on screen displays is indistinguishable from one in the wrong place,
 * which is how a mis-dated instant stayed invisible until day 7 part 2.
 *
 * A malformed instant is not a disagreement: there is nothing readable to disagree with, and
 * `clockTime` already renders those as `--:--`.
 */
export function filedElsewhere(day: string, occurredAt: string): boolean {
  const date = STORED_DATE.exec(occurredAt)?.[1]
  return date !== undefined && date !== day
}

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
 * The sentence a time that will not read is refused with — written once, here, where the refusal is made,
 * so the English locale says exactly this and the Farsi one says its own (D-163).
 */
export function timeRefusal(time: string): string {
  return `Enter a time as HH:MM — got "${time}".`
}

/**
 * The instant a card is saved with (D-044).
 *
 * A plain `<input type="datetime-local">` cannot do this job: its value carries no offset, so
 * saving one either drops the offset or re-derives it by pushing the value through `Date` — which
 * re-renders the moment in whatever zone the machine is in now, the exact thing D-041 forbids.
 * So the instant is *reassembled* instead, from parts that are each known exactly.
 *
 * **The `date` argument is the instant's own calendar date — never the journal day** (D-049).
 * `day` is which tab a card is filed under; `occurred_at` is when it happened, and it alone drives
 * ordering (D-026) and the running balance (SPEC.md §4). Deriving either from the other has been
 * got wrong three times in this codebase in three different disguises (D-024, D-026, D-045), so
 * the journal day is not a parameter here at all: the fourth instance cannot be written in this
 * function. The caller passes the date it means.
 *
 * The case that keeps catching people is the New York close. An entry written at 00:15 about
 * yesterday's session belongs on *yesterday's* tab, and it still happened after yesterday's 23:30
 * card. Dating the instant from the tab moves it to 00:15 yesterday — before the card it
 * followed — and silently reorders the balance printed beside both.
 *
 * Seconds are the other subtle part. `<input type="time">` shows minutes, so a card stored at
 * `:45` would come back as `:00` after an edit that never touched the clock — moving the instant
 * backwards for the same reason. The stored second is kept while the minute is the one already
 * recorded, and a genuinely changed time starts a fresh minute at `:00`.
 *
 * @param date the calendar date of the instant itself.
 * @param previous the card's existing `occurred_at`, or undefined when creating. The source of
 *                 the offset and of the stored second — nothing else.
 */
export function composeOccurredAt(
  date: string,
  time: string,
  previous: string | undefined,
  now: Date = new Date(),
): string {
  const match = TIME_FIELD.exec(time.trim())
  if (match === null) {
    // The alternative to refusing is filing the card at midnight on a day nobody chose — a wrong
    // number, written silently. The field is `required`, so this is the belt to that brace.
    throw new Error(timeRefusal(time))
  }

  const [, hours = '', minutes = '', seconds] = match
  const offset = previous === undefined ? currentOffset(now) : offsetOf(previous, now)

  return `${date}T${hours}:${minutes}:${seconds ?? keptSeconds(previous, hours, minutes)}${offset}`
}

function keptSeconds(previous: string | undefined, hours: string, minutes: string): string {
  if (previous === undefined) return '00'
  const match = STORED_CLOCK.exec(previous)
  return match?.[1] === hours && match[2] === minutes ? (match[3] ?? '00') : '00'
}
