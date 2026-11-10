import { z } from 'zod'

import { IsoInstantSchema } from './primitives.ts'
import { PrepLevelRowSchema, PrepRunRowSchema, type PrepLevelRow, type PrepRunRow } from './prep.ts'

/** One problem, as `ctx.addIssue` takes it — `backup-guard.ts`'s shape. */
interface Issue {
  readonly path: (string | number)[]
  readonly message: string
}

/**
 * **The indicator's 09:30 prep, in a backup** (0061, PREP-1, D-938) — spread into `BackupShapeSchema`. Optional, as every
 * list since 0015: a file from before 0061 holds neither. The indicator's files stay in MetaTrader's folder, but the
 * card's link exists nowhere else, so a restore must not lose it.
 *
 * **A run written before 0062 carries `confirmed_at`** — his «تأیید پرپ», which 0062 moved into the day's routine row
 * (SMB7-C, S2). The key is read here so it is never stripped in silence: null is nothing to keep and is dropped; a press
 * refuses the file with its reason (`prep1Issues`) — scope-warden's ruling: no second copy of the migration's move.
 */
export const PrepRunBackupSchema = PrepRunRowSchema.extend({ confirmed_at: IsoInstantSchema.nullable().optional() })
export type PrepRunBackup = z.infer<typeof PrepRunBackupSchema>

/** A run as the table takes it now: the pre-0062 key, null by the pre-flight, left out. */
export function runOfBackup(run: PrepRunBackup): PrepRunRow {
  const row: Record<string, unknown> = { ...run }
  delete row.confirmed_at
  return PrepRunRowSchema.parse(row)
}

export const PREP1_BACKUP_SHAPE = {
  prep_runs: z.array(PrepRunBackupSchema).optional(),
  prep_levels: z.array(PrepLevelRowSchema).optional(),
}

interface Held {
  readonly prep_runs?: readonly PrepRunBackup[] | undefined
  readonly prep_levels?: readonly PrepLevelRow[] | undefined
}

/**
 * **0061's two lists, judged before a restore touches anything**: each run once, one per (account, broker day, symbol) —
 * the table's UNIQUE — of an account the file holds, its card (when it names one) a card of the same account in the
 * file; each level once per (run, kind), of a run the file holds.
 */
export function prep1Issues(backup: Held, accountIds: ReadonlySet<string>, cardAccounts: ReadonlyMap<string, string>): Issue[] {
  const issues: Issue[] = []
  const runs = new Set<string>()
  const days = new Set<string>()
  ;(backup.prep_runs ?? []).forEach((run, index) => {
    if (runs.has(run.id)) issues.push({ path: ['prep_runs', index, 'id'], message: `prep run ${run.id} is in this backup twice — this backup is damaged` })
    runs.add(run.id)
    const day = `${run.account_id}/${run.broker_day}/${run.symbol}`
    if (days.has(day)) issues.push({ path: ['prep_runs', index, 'broker_day'], message: `the ${run.symbol} prep of ${run.broker_day} is in this backup twice — this backup is damaged` })
    days.add(day)
    if (!accountIds.has(run.account_id)) issues.push({ path: ['prep_runs', index, 'account_id'], message: `the prep of ${run.broker_day} belongs to an account that is not in this backup` })
    if (run.card_id !== null && cardAccounts.get(run.card_id) !== run.account_id) issues.push({ path: ['prep_runs', index, 'card_id'], message: `the prep of ${run.broker_day} names a card this backup does not hold on its account` })
    if (run.confirmed_at != null) issues.push({ path: ['prep_runs', index, 'confirmed_at'], message: `the prep of ${run.broker_day} holds a «تأیید پرپ» written before migration 0062 — this journal keeps the press in the day's routine row, and a restore never drops it in silence; the pre-migration image of 0062 holds that day as it was` })
  })
  const kinds = new Set<string>()
  ;(backup.prep_levels ?? []).forEach((level, index) => {
    if (!runs.has(level.run_id)) issues.push({ path: ['prep_levels', index, 'run_id'], message: 'a prep level names a run that is not in this backup' })
    const key = `${level.run_id}/${level.kind}`
    if (kinds.has(key)) issues.push({ path: ['prep_levels', index, 'kind'], message: `a prep run holds ${level.kind} twice in this backup — this backup is damaged` })
    kinds.add(key)
  })
  return issues
}
