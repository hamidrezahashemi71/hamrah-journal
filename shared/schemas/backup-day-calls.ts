import { z } from 'zod'

import { contextIssues } from './backup-reviews.ts'
import { DayContextSchema, type DayContext } from './day-context.ts'
import { DayEndSchema, type DayEnd } from './day-end.ts'
import { DayMoodSchema, type DayMood } from './day-mood.ts'
import { DayPauseSchema, type DayPause } from './day-pause.ts'
import { pauseIssues } from './backup-day-pauses.ts'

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
  /** **The days he ended** (0043, GREEN-3 D): optional likewise, cascading with the account. A file from before 0043 holds none. */
  day_ends: z.array(DayEndSchema).optional(),
  /**
   * **His pauses** (0088, PAUSE-1, D-1119): optional likewise, cascading with the account, in the order they began. A file
   * from before 0088 holds none, and the journal is replaced as it was.
   */
  day_pauses: z.array(DayPauseSchema).optional(),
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

/** The ended days, judged likewise: an id once, one per account and day (the UNIQUE), each of an account the file holds. */
export function dayEndIssues(ends: readonly DayEnd[], accountIds: ReadonlySet<string>): Issue[] {
  const issues: Issue[] = []
  const ids = new Set<string>()
  const days = new Set<string>()
  ends.forEach((end, index) => {
    if (ids.has(end.id)) issues.push({ path: ['day_ends', index, 'id'], message: `day_ends contains ${end.id} twice — this backup is damaged` })
    ids.add(end.id)
    const day = `${end.account_id} ${end.broker_day}`
    if (days.has(day)) issues.push({ path: ['day_ends', index, 'broker_day'], message: `${end.broker_day} is ended twice for one account — this backup is damaged` })
    days.add(day)
    if (!accountIds.has(end.account_id)) {
      issues.push({ path: ['day_ends', index, 'account_id'], message: `the end of ${end.broker_day} belongs to account ${end.account_id}, which is not in this backup` })
    }
  })
  return issues
}

/** Every list's issues — 0033's `contextIssues`, 0038's `moodIssues`, 0043's `dayEndIssues` and 0088's `pauseIssues`. */
export function dayCallIssues(
  backup: {
    readonly day_contexts?: readonly DayContext[] | undefined; readonly day_moods?: readonly DayMood[] | undefined
    readonly day_ends?: readonly DayEnd[] | undefined; readonly day_pauses?: readonly DayPause[] | undefined
  },
  accountIds: ReadonlySet<string>,
): Issue[] {
  return [
    ...contextIssues(backup.day_contexts ?? [], accountIds), ...moodIssues(backup.day_moods ?? [], accountIds), ...dayEndIssues(backup.day_ends ?? [], accountIds),
    ...pauseIssues(backup.day_pauses ?? [], backup.day_ends ?? [], accountIds),
  ]
}
