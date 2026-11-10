import { z } from 'zod'

import { DayRoutineRowSchema, type DayRoutineRow } from './day-routine.ts'

/** One problem, as `ctx.addIssue` takes it — `backup-guard.ts`'s shape. */
interface Issue {
  readonly path: (string | number)[]
  readonly message: string
}

/**
 * **The day's routine rows, in a backup** (0062, SMB7-C, S2) — spread into `BackupShapeSchema`. Optional, as every list
 * since 0015: a file from before 0062 holds none. His «تأیید پرپ», his finished routine and his strength read exist
 * nowhere else, so a restore must not lose them.
 */
export const SMB7C_BACKUP_SHAPE = {
  day_routines: z.array(DayRoutineRowSchema).optional(),
}

interface Held {
  readonly day_routines?: readonly DayRoutineRow[] | undefined
}

/**
 * **0062's list, judged before a restore touches anything**: one row per (account, broker day) — the table's primary
 * key — of an account the file holds, and its No-Trade note (when it names one) a card of the same account in the file.
 */
export function smb7cIssues(backup: Held, accountIds: ReadonlySet<string>, cardAccounts: ReadonlyMap<string, string>): Issue[] {
  const issues: Issue[] = []
  const days = new Set<string>()
  ;(backup.day_routines ?? []).forEach((row, index) => {
    const day = `${row.account_id}/${row.broker_day}`
    if (days.has(day)) issues.push({ path: ['day_routines', index, 'broker_day'], message: `the routine of ${row.broker_day} is in this backup twice — this backup is damaged` })
    days.add(day)
    if (!accountIds.has(row.account_id)) issues.push({ path: ['day_routines', index, 'account_id'], message: `the routine of ${row.broker_day} belongs to an account that is not in this backup` })
    if (row.no_trade_card_id !== null && cardAccounts.get(row.no_trade_card_id) !== row.account_id) {
      issues.push({ path: ['day_routines', index, 'no_trade_card_id'], message: `the routine of ${row.broker_day} names a No-Trade note this backup does not hold on its account` })
    }
  })
  return issues
}
