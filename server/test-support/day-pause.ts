import type { DayPause, PauseSpan } from '../../shared/schemas/day-pause.ts'
import { localDay } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { addPause } from '../repository/day-pauses.ts'

/**
 * **A pause of the account from `from` to `ends`, as the table holds one** (PAUSE-1) — for a test that needs the day paused
 * without the route's clock: its day is `from`'s local day, which `day_pause_within_its_day` admits whatever the account's zone.
 */
export function pauseFrom(db: Db, accountId: string, from: Date, ends: Date, span: PauseSpan = 'TIMED'): DayPause {
  return addPause(db, {
    id: crypto.randomUUID(), account_id: accountId, broker_day: localDay(from), paused_at: from.toISOString(), span,
    ends_at: ends.toISOString(), ended_at: null, ended_by: null,
  })
}
