import { type BulkBook, type BulkCard, followsLegOne, groupsOf } from '../../shared/play-bulk/groups.ts'
import type { LastBulk, PlayBulkUndone, UndoRefusal } from '../../shared/schemas/play-bulk.ts'
import type { Db } from '../db/connection.ts'
import { BulkRefused, writePlay } from './play-bulk-card.ts'
import { readBulkBook } from './play-bulk-read.ts'

/**
 * **«واگرد»: the account's last bulk change of plays, taken back whole** (SETUP-BULK-1, D-1189; his ruling of 2026-12-02 11:16:
 * "one press undoes the LAST bulk change as one batch, refused with the cards named if any was changed again since").
 *
 * **The one place a value from the history is put back** (SPEC §2): the play, of the cards that change wrote, as it stood before
 * it — no other column, no other change, no older batch. It stays open until his next bulk change on the account.
 *
 * **The last batch is the one holding the greatest revision id** among the account's cards, the bin's included: ids only grow and
 * a restore puts them back as recorded, while `at` is to the second, on a clock that can be set back. **Taken back** is a batch
 * with an UNDO row — the table's unique index holds that too.
 */
interface Written {
  readonly card_id: string
  readonly ref: string
  readonly at: string
  readonly from: string | null
  readonly to: string
  /** The card as it stands now. */
  readonly setup_id: string | null
  readonly binned: number
  readonly answers: number
  readonly last_row: number
}

interface Batch {
  readonly id: string
  readonly written: readonly Written[]
  readonly undone: boolean
}

function lastBatchId(db: Db, accountId: string): string | null {
  const row = db.prepare(
    `SELECT revision.batch_id AS id FROM card_revisions AS revision JOIN cards AS card ON card.id = revision.card_id
      WHERE card.account_id = ? AND revision.batch_id IS NOT NULL ORDER BY revision.id DESC LIMIT 1`,
  ).get(accountId) as { id: string } | undefined
  return row?.id ?? null
}

function lastBatch(db: Db, accountId: string): Batch | null {
  const id = lastBatchId(db, accountId)
  if (id === null) return null
  const written = db.prepare<[string], Written>(
    `SELECT card.id AS card_id, card.ref, revision.at, json_extract(change.value, '$.from') AS "from", json_extract(change.value, '$.to') AS "to",
            card.setup_id, card.deleted_at IS NOT NULL AS binned, card.checklist_answers IS NOT NULL AS answers, revision.id AS last_row
       FROM card_revisions AS revision
       JOIN cards AS card ON card.id = revision.card_id
       JOIN json_each(revision.changes) AS change
      WHERE revision.batch_id = ? AND revision.batch_role = 'CHANGE' AND json_extract(change.value, '$.field') = 'setup_id'
      ORDER BY revision.id`,
  ).all(id)
  const undone = db.prepare(`SELECT 1 FROM card_revisions WHERE batch_id = ? AND batch_role = 'UNDO' LIMIT 1`).get(id) !== undefined
  return { id, written, undone }
}

/**
 * Why the change cannot be taken back, card by card: its play was changed since, it is in the bin, or it holds the new play's
 * checklist answers now — which the old play would leave with no items. An edit of anything else since is no reason.
 */
function refusedOf({ written }: Batch): readonly UndoRefusal[] {
  return written.flatMap((card): UndoRefusal[] => {
    if (card.setup_id !== card.to) return [{ ref: card.ref, why: 'CHANGED' }]
    if (card.binned === 1) return [{ ref: card.ref, why: 'BINNED' }]
    return card.answers === 1 ? [{ ref: card.ref, why: 'CHECKLIST' }] : []
  })
}

/** How many cards read their play by it: the cards it wrote, and the later legs that follow a leg 1 among them. */
function cardsOf(book: BulkBook, written: readonly Written[]): number {
  const ids = new Set(written.map((card) => card.card_id))
  const followers = written.flatMap((one) => {
    const card = book.get(one.card_id)
    return card === null ? [] : book.legsOf(card).filter((leg) => !leg.binned && followsLegOne(book, leg) && !ids.has(leg.id) && ids.has(book.firstLegOf(leg)?.id ?? ''))
  })
  return ids.size + new Set(followers.map((leg) => leg.id)).size
}

/** The dialog's top line: the account's last change, whether it was taken back, and what would refuse that. */
export function lastBulk(db: Db, accountId: string): LastBulk | null {
  const batch = lastBatch(db, accountId)
  const [first] = batch?.written ?? []
  if (batch === null || first === undefined) return null
  return {
    batch_id: batch.id, at: first.at, setup_id: first.to, cards: cardsOf(readBulkBook(db, accountId), batch.written),
    undone: batch.undone, refused: batch.undone ? [] : [...refusedOf(batch)],
  }
}

/**
 * Cards that came together with a moved one since — a trade linked to a moved plan, which took its play or had it already; the
 * plan a moved trade was linked to — and keep the new play: the change never wrote them, so its undo does not. Named in the answer, one in the bin too, which would come back
 * on it. A card that stood beside them on that play BEFORE the change is not named: the undo leaves that pair as it found it.
 */
function joinedSince(db: Db, book: BulkBook, { written }: Batch): string[] {
  const ids = new Set(written.map((card) => card.card_id))
  const [first] = written
  if (first === undefined) return []
  const last = Math.max(...written.map((card) => card.last_row))
  const changed = db.prepare<[string, number, string], { one: number }>(
    `SELECT 1 AS one FROM card_revisions AS revision JOIN json_each(revision.changes) AS change
      WHERE revision.card_id = ? AND revision.id > ? AND json_extract(change.value, '$.field') = ? LIMIT 1`,
  )
  const since = (cardId: string, field: 'setup_id' | 'from_plan_card_id'): boolean => changed.get(cardId, last, field) !== undefined
  const joined = (card: BulkCard): boolean =>
    since(card.id, 'setup_id') || since(card.id, 'from_plan_card_id') || book.tradesOf(card).some((trade) => ids.has(trade.id) && since(trade.id, 'from_plan_card_id'))
  return groupsOf(book, [...ids]).flat()
    .filter(({ card }) => !ids.has(card.id) && card.setup_id === first.to && joined(card))
    .map(({ card }) => card.ref)
}

export interface BulkUndo {
  readonly accountId: string
  readonly batchId: string
  readonly at: string
  readonly sim: boolean
}

export function undoPlays(db: Db, { accountId, batchId, at, sim }: BulkUndo): PlayBulkUndone {
  if (sim) throw new BulkRefused('SIM', 'the simulator’s clock can step back, so a bulk change of plays is not taken back there')
  return db.transaction((): PlayBulkUndone => {
    const batch = lastBatch(db, accountId)
    if (batch?.id !== batchId) throw new BulkRefused('NOT_LAST', 'only the last bulk change of this account can be taken back')
    if (batch.undone) throw new BulkRefused('UNDONE', 'this bulk change was taken back already')
    const refused = refusedOf(batch)
    if (refused.length > 0) throw new BulkRefused('CHANGED', 'some of its cards changed since — nothing was taken back', { cards: refused })
    const book = readBulkBook(db, accountId)
    const joined = joinedSince(db, book, batch)
    for (const card of batch.written) writePlay(db, card.card_id, card.from, at, { id: batchId, role: 'UNDO' })
    return { reverted: cardsOf(book, batch.written), joined }
  }).immediate()
}
