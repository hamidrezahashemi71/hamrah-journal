import { clockTime, instantDateOf } from '../cards/time.ts'
import { shortDayLabel } from '../journal/month.ts'

/**
 * The two sentences the panel and the confirmation both have to say, in one place — because they
 * are saying them about the *same* backup and must not describe it differently. A dialog that
 * names a different time from the row that opened it is a dialog the person has to stop and
 * reconcile, in the one moment they are deciding whether to delete their journal.
 */

/** "1 card" / "2 cards" / "no cards" — the counts are the point, so they read as language. */
export function describe(count: number, noun: string): string {
  if (count === 0) return `no ${noun}s`
  return `${String(count)} ${noun}${count === 1 ? '' : 's'}`
}

/**
 * "12 Sep at 14:30" — the digits the instant carries, not what a conversion makes of them (D-041).
 *
 * Falls back to the raw string rather than to a blank. `IsoInstantSchema` should make a malformed
 * instant impossible, but the one thing this label must never do is *quietly* render nothing:
 * "Restore the backup from  at ?" is a confirmation with a hole in the only fact it is asking
 * about, and a person would have no way to tell which backup they were being offered.
 */
export function takenAtLabel(createdAt: string): string {
  const day = shortDayLabel(instantDateOf(createdAt, ''))
  const clock = clockTime(createdAt)

  if (day === '' || clock === '--:--') return createdAt
  return `${day} at ${clock}`
}
