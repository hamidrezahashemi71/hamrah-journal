import { z } from 'zod'

import { CardRevisionSchema, changesThePlay, type CardRevision } from './card-revision.ts'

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
 * for is not a problem here: the restore supplies its revision 0. `cardAccounts`: every card of the file, and its account.
 */
export function revisionIssues(revisions: readonly CardRevision[], cardAccounts: ReadonlyMap<string, string>): Issue[] {
  const issues: Issue[] = []
  const seen = new Set<string>()
  const once = (key: string, path: (string | number)[], what: string): void => {
    if (seen.has(key)) issues.push({ path, message: `${what} is in this backup twice — this backup is damaged` })
    seen.add(key)
  }
  revisions.forEach((revision, index) => {
    once(`id/${String(revision.id)}`, ['card_revisions', index, 'id'], `revision ${String(revision.id)}`)
    once(`seq/${revision.card_id}/${String(revision.seq)}`, ['card_revisions', index, 'seq'], `revision ${String(revision.seq)} of card ${revision.card_id}`)
    if (!cardAccounts.has(revision.card_id)) {
      issues.push({ path: ['card_revisions', index, 'card_id'], message: `revision ${String(revision.id)} belongs to card ${revision.card_id}, which is not in this backup` })
    }
  })
  return [...issues, ...batchIssues(revisions, cardAccounts)]
}

/**
 * **0092's batches** (SETUP-BULK-1, D-1186) — every row the table would refuse half way through a restore, refused before
 * anything is written: half a mark, a mark on a row that is not his edit, two CHANGE or two UNDO of one card in one batch. And
 * two things no constraint can say: a batch row that changes no play, and one batch over two accounts' cards — the writer
 * refuses both too (`assertBatch`), so a backup is never stopped by a row the journal took.
 *
 * An UNDO whose CHANGE is not in the file is NOT a problem: the batch reads as undone, and missing history never refuses a
 * restore (D-605).
 */
function batchIssues(revisions: readonly CardRevision[], cardAccounts: ReadonlyMap<string, string>): Issue[] {
  const issues: Issue[] = []
  const held = new Set<string>()
  const accountOf = new Map<string, string | undefined>()
  revisions.forEach((revision, index) => {
    const { batch_id: batch, batch_role: role } = revision
    const refuse = (message: string): void => { issues.push({ path: ['card_revisions', index, 'batch_id'], message: `revision ${String(revision.id)} ${message} — this backup is damaged` }) }
    if (batch === null || role === null) {
      if (batch !== role) refuse('holds half the mark of a bulk change')
      return
    }
    if (revision.actor !== 'owner' || revision.seq === 0) refuse('is marked as a bulk change and is not an edit of his')
    if (!changesThePlay(revision.changes)) refuse('is marked as a bulk change and changes no play')
    const key = `${revision.card_id}/${batch}/${role}`
    if (held.has(key)) refuse(`is the second ${role} of bulk change ${batch} on card ${revision.card_id}`)
    held.add(key)
    const account = cardAccounts.get(revision.card_id)
    if (accountOf.has(batch) && accountOf.get(batch) !== account) refuse(`puts bulk change ${batch} on two accounts`)
    else accountOf.set(batch, account)
  })
  return issues
}
