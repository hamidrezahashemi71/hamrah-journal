import { diffCards, initialChanges } from '../../shared/card-revisions/diff.ts'
import type { Card } from '../../shared/schemas/card.ts'
import {
  CardRevisionSchema,
  changesThePlay,
  type CardRevision,
  type RevisionActor,
  type RevisionBatch,
  type RevisionChange,
  type RevisionImage,
} from '../../shared/schemas/card-revision.ts'
import type { Db } from '../db/connection.ts'
import { refuseOwnerOnTwinCard } from './mechanical-refusals.ts'

/**
 * **All SQL for `card_revisions`** (0037, FIELD-1E, D-602) — and `appendRevision`, the one helper every write to a card
 * goes through. It is called by the repository writers themselves, inside their transaction, each of which takes who is
 * writing as a required argument (`WrittenBy`): a caller cannot write a card and forget to say so, and a writer that
 * forgets to append is caught by `revision-writers.test.ts`, which reads every file of SQL that writes a card.
 */

/**
 * Who is writing, and one thing more at most:
 * - `join` — for an image of the save that just wrote the card, the id that save answered with (Q2, D-604): the write joins
 *   that revision when it may (`joinable`);
 * - `batch` — the bulk change of plays this write is part of, or its undo (0092, D-1186). His own edit only, and never with a
 *   `join`: a joined write has no row of its own to carry the mark.
 */
export type WrittenBy =
  | { readonly by: RevisionActor; readonly join?: number | null; readonly batch?: undefined }
  | { readonly by: 'owner'; readonly batch: RevisionBatch; readonly join?: undefined }

/** His own write — the form, a press — with no save to join. */
export const BY_OWNER = { by: 'owner' } as const satisfies WrittenBy

/** A restore's write: rows put back as the file recorded them, with the file's own history (`restore-revisions.ts`). */
export const AS_RECORDED = 'as-recorded'
export type AsRecorded = typeof AS_RECORDED

interface RevisionCommon {
  readonly written: WrittenBy
  /** When, as the write stamps it — kept in UTC. */
  readonly at: string
  /** A change that is not a column — a plan's closure (Q3). */
  readonly changes?: readonly RevisionChange[]
  readonly imagesAdded?: readonly RevisionImage[]
  readonly imagesRemoved?: readonly RevisionImage[]
}

/**
 * A write of the card's columns — `before` null for its creation (revision 0) — or a write beside them that names the
 * card only: an image, a plan's closure.
 */
export type RevisionInput =
  | (RevisionCommon & { readonly card: Card; readonly before: Card | null })
  | (RevisionCommon & { readonly cardId: string })

const COLUMNS = 'id, card_id, at, actor, changes, images_added, images_removed, seq, batch_id, batch_role'

/**
 * Append what a write changed, or join it to the revision named — and return that revision's id; null when the write
 * changed nothing, which appends nothing. A creation is always written, as revision 0.
 */
export function appendRevision(db: Db, input: RevisionInput): number | null {
  const cardId = 'card' in input ? input.card.id : input.cardId
  refuseOwnerOnTwinCard(db, cardId, input.written.by) // a mechanical card is never his to write (SIM-4)
  const creation = 'card' in input && input.before === null
  const fields = !('card' in input) ? [] : input.before === null ? initialChanges(input.card) : diffCards(input.before, input.card)
  const changes = [...fields, ...(input.changes ?? [])]
  const added = input.imagesAdded ?? []
  const removed = input.imagesRemoved ?? []

  const joined = joinable(db, cardId, input.written)
  if (joined !== null) {
    if (changes.length + added.length + removed.length === 0) return joined.id
    db.prepare('UPDATE card_revisions SET changes = ?, images_added = ?, images_removed = ? WHERE id = ?').run(
      JSON.stringify(mergeChanges(joined.changes, changes)),
      JSON.stringify([...joined.images_added, ...added]),
      JSON.stringify([...joined.images_removed, ...removed]),
      joined.id,
    )
    return joined.id
  }
  if (!creation && changes.length + added.length + removed.length === 0) return null

  const batch = input.written.batch ?? null
  if (batch !== null) assertBatch(db, cardId, batch, changes)
  const seq = creation ? 0 : nextSeq(db, cardId)
  const info = db
    .prepare(`INSERT INTO card_revisions (card_id, at, actor, changes, images_added, images_removed, seq, batch_id, batch_role) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(cardId, utc(input.at), input.written.by, JSON.stringify(changes), JSON.stringify(added), JSON.stringify(removed), seq, batch?.id ?? null, batch?.role ?? null)
  return Number(info.lastInsertRowid)
}

/**
 * **What a backup's pre-flight refuses of a batch and the table cannot say, refused here, before the row is written** (D-1186):
 * a row that changes no play, and one batch over two accounts' cards. A backup is judged by that pre-flight as it is TAKEN, so
 * one such row would stop every backup after it. The rest is the table's own (0092's CHECKs, its unique index).
 */
function assertBatch(db: Db, cardId: string, batch: RevisionBatch, changes: readonly RevisionChange[]): void {
  if (!changesThePlay(changes)) throw new Error(`batch ${batch.id}: the write to card ${cardId} changes no play`)
  const elsewhere = db
    .prepare(`SELECT 1 FROM card_revisions AS held JOIN cards AS other ON other.id = held.card_id
               WHERE held.batch_id = ? AND other.account_id <> (SELECT account_id FROM cards WHERE id = ?) LIMIT 1`)
    .get(batch.id, cardId)
  if (elsewhere !== undefined) throw new Error(`batch ${batch.id} holds cards of another account than card ${cardId}'s`)
}

/**
 * **The revision a write may join**: the one it names, if that is this card's, its latest, and by the same actor.
 * Anything else — a stale id, another card's, a save since, an id from a form left open overnight — is not refused:
 * the write gets a revision of its own, so an image is never lost over a bookkeeping id (owner's answer to Q2).
 * **Nor is a bulk change's row ever joined** (0092, D-1186): it is final — a later change folded into it would be what its undo
 * reads as the batch's own — and the table's trigger would refuse the UPDATE, losing the image with it.
 */
function joinable(db: Db, cardId: string, written: WrittenBy): CardRevision | null {
  if (written.join === undefined || written.join === null) return null
  const row = getRevision(db, written.join)
  if (row?.card_id !== cardId || row.actor !== written.by || row.batch_id !== null) return null
  return row.seq === maxSeq(db, cardId) ? row : null
}

/** A field written twice in one revision keeps its first `from` and its last `to`. */
function mergeChanges(held: readonly RevisionChange[], more: readonly RevisionChange[]): RevisionChange[] {
  const merged = [...held]
  for (const change of more) {
    const index = merged.findIndex((one) => one.field === change.field)
    const earlier = index === -1 ? undefined : merged[index]
    if (earlier === undefined) merged.push(change)
    else merged[index] = { field: change.field, from: earlier.from, to: change.to }
  }
  return merged
}

function maxSeq(db: Db, cardId: string): number | null {
  const row = db.prepare('SELECT MAX(seq) AS seq FROM card_revisions WHERE card_id = ?').get(cardId) as { seq: number | null }
  return row.seq
}

function nextSeq(db: Db, cardId: string): number {
  const held = maxSeq(db, cardId)
  return held === null ? 1 : held + 1
}

/** `…Z`, as 0037's CHECK holds it — the same instant as the write's own stamp. */
export function utc(at: string): string {
  return new Date(at).toISOString()
}

function revisionOfRow(row: unknown): CardRevision {
  const columns = row as Record<string, unknown>
  const json = (value: unknown): unknown => (typeof value === 'string' ? JSON.parse(value) : value)
  return CardRevisionSchema.parse({
    ...columns,
    changes: json(columns.changes),
    images_added: json(columns.images_added),
    images_removed: json(columns.images_removed),
  })
}

export function getRevision(db: Db, id: number): CardRevision | null {
  const row: unknown = db.prepare(`SELECT ${COLUMNS} FROM card_revisions WHERE id = ?`).get(id)
  return row === undefined ? null : revisionOfRow(row)
}

/** The id of a card's latest revision — what a card save answers with, for its images to join (D-604). */
export function latestRevisionId(db: Db, cardId: string): number | null {
  const row = db.prepare('SELECT id FROM card_revisions WHERE card_id = ? ORDER BY seq DESC LIMIT 1').get(cardId) as { id: number } | undefined
  return row?.id ?? null
}

/** These revisions, by id — the events a day's #live cards were born from (LIVE-1); an id with no row is not answered. */
export function listRevisionsByIds(db: Db, ids: readonly number[]): CardRevision[] {
  if (ids.length === 0) return []
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM card_revisions WHERE id IN (${ids.map(() => '?').join(', ')})`).all(...ids)
  return rows.map(revisionOfRow)
}

/** **Each card's creation — its revision 0 — in one query** (SMB7-A, D-927); a card with none is not in the answer. */
export function listCreationsByCards(db: Db, cardIds: readonly string[]): CardRevision[] {
  if (cardIds.length === 0) return []
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM card_revisions WHERE seq = 0 AND card_id IN (${cardIds.map(() => '?').join(', ')})`).all(...cardIds)
  return rows.map(revisionOfRow)
}

/** A card's history, newest first — creation included, last. */
export function listRevisions(db: Db, cardId: string): CardRevision[] {
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM card_revisions WHERE card_id = ? ORDER BY seq DESC`).all(cardId)
  return rows.map(revisionOfRow)
}

/** How many saves changed each card after its creation — the accordion's N; a card with none is not in the answer. */
export function countRevisionsByCards(db: Db, cardIds: readonly string[]): Record<string, number> {
  if (cardIds.length === 0) return {}
  const rows = db
    .prepare(
      `SELECT card_id, COUNT(*) AS n FROM card_revisions WHERE seq > 0 AND card_id IN (${cardIds.map(() => '?').join(', ')}) GROUP BY card_id`,
    )
    .all(...cardIds) as { card_id: string; n: number }[]
  return Object.fromEntries(rows.map((row) => [row.card_id, row.n]))
}

/** Every revision, for a backup — by id, so two backups of one journal are byte-equal. */
export function listAllRevisions(db: Db): CardRevision[] {
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM card_revisions ORDER BY id`).all()
  return rows.map(revisionOfRow)
}

/** A backup's revision, put back as it was — id, actor and all — after its card, inside the restore's transaction. */
export function putBackRevision(db: Db, revision: CardRevision): void {
  const row = CardRevisionSchema.parse(revision)
  db.prepare(`INSERT INTO card_revisions (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    row.id, row.card_id, row.at, row.actor, JSON.stringify(row.changes), JSON.stringify(row.images_added), JSON.stringify(row.images_removed), row.seq, row.batch_id, row.batch_role,
  )
}

/** An image as the history names it. */
export function revisionImage(image: { file_path: string; original_name: string | null }): RevisionImage {
  return { path: image.file_path, name: image.original_name }
}
