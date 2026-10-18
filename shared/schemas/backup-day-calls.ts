import { z } from 'zod'

import { contextIssues } from './backup-reviews.ts'
import { DayContextSchema, type DayContext } from './day-context.ts'
import { DayMoodSchema, type DayMood } from './day-mood.ts'

/** One problem, as `ctx.addIssue` takes it — `backup-guard.ts`'s shape. */
interface Issue {
  readonly path: (string | number)[]
  readonly message: string
}

/**
 * **What he sets from the header, in a backup** — spread into `BackupShapeSchema`. Moved here whole from `backup.ts`
 * when 0038 would have taken that file past the 250-line rule (FIELD-1F, D-618).
 */
export const DAY_CALLS_BACKUP_SHAPE = {
  /**
   * **His day-context calls** (0033, CTX-1): optional, and cascading with the account. In the order they were written,
   * so two calls of one instant keep which was the later. A file from before 0033 holds none, and the journal is
   * replaced as it was (D-541's ruling, as 0032 followed it).
   */
  day_contexts: z.array(DayContextSchema).optional(),
  /**
   * **His moods** (0038, FIELD-1F): optional likewise, cascading with the account, in the order written. A file from
   * before 0038 holds none, and the journal is replaced as it was.
   */
  day_moods: z.array(DayMoodSchema).optional(),
}

/** The moods, judged before a restore touches anything: an id once (the primary key), each of an account the file holds. */
export function moodIssues(moods: readonly DayMood[], accountIds: ReadonlySet<string>): Issue[] {
  const issues: Issue[] = []
  const ids = new Set<string>()
  moods.forEach((mood, index) => {
    if (ids.has(mood.id)) issues.push({ path: ['day_moods', index, 'id'], message: `day_moods contains ${mood.id} twice — this backup is damaged` })
    ids.add(mood.id)
    if (!accountIds.has(mood.account_id)) {
      issues.push({ path: ['day_moods', index, 'account_id'], message: `a mood of ${mood.broker_day} belongs to account ${mood.account_id}, which is not in this backup` })
    }
  })
  return issues
}

/** Both lists' issues — 0033's `contextIssues` and 0038's `moodIssues`. */
export function dayCallIssues(backup: { readonly day_contexts?: readonly DayContext[] | undefined; readonly day_moods?: readonly DayMood[] | undefined }, accountIds: ReadonlySet<string>): Issue[] {
  return [...contextIssues(backup.day_contexts ?? [], accountIds), ...moodIssues(backup.day_moods ?? [], accountIds)]
}
