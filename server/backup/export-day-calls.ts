import type { Backup } from '../../shared/schemas/backup.ts'
import type { Db } from '../db/connection.ts'
import { listAllDayContexts } from '../repository/day-contexts.ts'
import { listAllDayEnds } from '../repository/day-ends.ts'
import { listAllDayMoods } from '../repository/day-moods.ts'
import { listAllPauses } from '../repository/day-pauses.ts'

/**
 * **What he sets from the header, read whole into `journal.json`** — `DAY_CALLS_BACKUP_SHAPE`'s rows
 * (`shared/schemas/backup-day-calls.ts`), spread into `exportJournal` as `executorRowsOf` is. Moved here from `export.ts`
 * when PAUSE-1's table would have taken that file past the 250-line rule (its commit 1, no behaviour change: the backup's
 * keys come in the schema's order whatever order they are read in, so the file is byte-equal).
 */
export function dayCallRowsOf(db: Db): Pick<Backup, 'day_contexts' | 'day_moods' | 'day_ends' | 'day_pauses'> {
  return {
    day_contexts: listAllDayContexts(db), // 0033
    day_moods: listAllDayMoods(db), // 0038
    day_ends: listAllDayEnds(db), // 0043
    day_pauses: listAllPauses(db), // 0088 (PAUSE-1)
  }
}
