import type { ReactNode } from 'react'

import { clockTime, instantDateOf } from '../cards/time.ts'
import { shortDayLabel } from '../journal/month.ts'

/**
 * **When a backup was taken**, said the same way by the panel and the confirmation — because they are saying it
 * about the *same* backup and must not describe it differently. A dialog that names a different time from the row
 * that opened it is a dialog the person has to stop and reconcile, in the one moment they are deciding whether to
 * delete their journal.
 *
 * The digits come from the instant itself, not from what a conversion makes of them (D-041); the words around
 * them — "at", `ساعت` — are the backup locale's `takenAt` (12b-3), which also moved the counts' `describe` there.
 *
 * Falls back to the raw string rather than to a blank. `IsoInstantSchema` should make a malformed instant
 * impossible, but the one thing this label must never do is *quietly* render nothing: "Restore the backup from  ?"
 * is a confirmation with a hole in the only fact it is asking about.
 */
export function takenAtLabel(createdAt: string, say: (day: string, clock: string) => ReactNode): ReactNode {
  const day = shortDayLabel(instantDateOf(createdAt, ''))
  const clock = clockTime(createdAt)

  if (day === '' || clock === '--:--') return createdAt
  return say(day, clock)
}
