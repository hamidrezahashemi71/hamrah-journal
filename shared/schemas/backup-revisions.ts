import { z } from 'zod'

import { CardRevisionSchema, type CardRevision } from './card-revision.ts'

/** One problem, as `ctx.addIssue` takes it — `backup-guard.ts`'s shape. */
interface Issue {
  readonly path: (string | number)[]
  readonly message: string
}

/**
 * **Every card's edit history, in a backup** (0037, FIELD-1E, D-605) — spread into `BackupShapeSchema`. Optional, as
 * every list since 0015: a file from before 0037 holds none, and a restore gives each of its cards a revision 0 by
 * `restore` (owner's answer to Q4) — missing history never refuses a restore.
 */
export const REVISION_BACKUP_SHAPE = {
  card_revisions: z.array(CardRevisionSchema).optional(),
}

/**
 * **0037's list, judged before a restore touches anything** — the *when* argument of `BackupSchema`. Each id once; each
 * `(card, seq)` once (`uq_card_revisions_card_seq`); and each row's card in the file. A card the file holds no history
 * for is not a problem here: the restore supplies its revision 0.
 */
export function revisionIssues(revisions: readonly CardRevision[], cardIds: ReadonlySet<string>): Issue[] {
  const issues: Issue[] = []
  const seen = new Set<string>()
  const once = (key: string, path: (string | number)[], what: string): void => {
    if (seen.has(key)) issues.push({ path, message: `${what} is in this backup twice — this backup is damaged` })
    seen.add(key)
  }
  revisions.forEach((revision, index) => {
    once(`id/${String(revision.id)}`, ['card_revisions', index, 'id'], `revision ${String(revision.id)}`)
    once(`seq/${revision.card_id}/${String(revision.seq)}`, ['card_revisions', index, 'seq'], `revision ${String(revision.seq)} of card ${revision.card_id}`)
    if (!cardIds.has(revision.card_id)) {
      issues.push({ path: ['card_revisions', index, 'card_id'], message: `revision ${String(revision.id)} belongs to card ${revision.card_id}, which is not in this backup` })
    }
  })
  return issues
}
