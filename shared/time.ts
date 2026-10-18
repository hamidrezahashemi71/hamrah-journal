/**
 * Local time, which for this app means the user's own clock.
 *
 * These live in `shared/` rather than `server/domain/` because the client needs them: a new
 * card's time is auto-filled from the system clock (UX rule 3) and the day tabs are local
 * dates. See ARCHITECTURE.md D-022.
 */

const pad = (value: number, width = 2): string => String(value).padStart(width, '0')

/**
 * The LOCAL calendar day, `YYYY-MM-DD` — the journal day (SPEC.md §3).
 *
 * Built from local getters, never from `toISOString().slice(0, 10)`. That expression yields the
 * UTC date, which is a different day whenever the local date and the UTC date disagree. In
 * Tehran (UTC+3:30, ahead of UTC) the UTC date is the same or *earlier*, so the entry that goes
 * astray is the one written between midnight and 03:30 — it would be filed under yesterday,
 * which is exactly when the New York close gets journalled. A lint rule bans the expression
 * outright; this is its replacement.
 */
export function localDay(date: Date = new Date()): string {
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/**
 * An ISO-8601 instant carrying the local UTC offset, e.g. `2026-09-09T23:30:00+03:30`.
 *
 * The offset is read from the date itself rather than hardcoded: a literal `+03:30` would be a
 * latent bug the moment a timezone policy changes, and Iran has changed its DST rules before.
 * `+00:00` is written out in full rather than as `Z` so every stored instant has the same shape.
 */
export function nowIsoWithOffset(date: Date = new Date()): string {
  // getTimezoneOffset is minutes *behind* UTC: Tehran (UTC+3:30) reports -210.
  const offsetMinutes = -date.getTimezoneOffset()
  const sign = offsetMinutes < 0 ? '-' : '+'
  const absolute = Math.abs(offsetMinutes)

  const calendar = `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
  const clock = `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`

  return `${calendar}T${clock}${sign}${pad(Math.trunc(absolute / 60))}:${pad(absolute % 60)}`
}

/**
 * An instant on the local clock, `YYYY-MM-DD HH:MM` — when an edit of a card happened (FIELD-1E, D-607). Local getters,
 * as `localDay`, so a `…Z` stored at 22:00 UTC reads as the next day's 01:30 in Tehran, as it was for him.
 */
export function localDateTime(at: string): string {
  return nowIsoWithOffset(new Date(at)).slice(0, 16).replace('T', ' ')
}
