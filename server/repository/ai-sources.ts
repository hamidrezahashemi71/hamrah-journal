import { AiSourceSchema, type AiSource, type AiSourceInUse } from '../../shared/schemas/ai-source.ts'
import type { Db } from '../db/connection.ts'
import { WriteRefused } from './refusals.ts'

/**
 * All SQL for `ai_sources` (migration 0029, SET-1) — the AIs an `#analysis` or a `#note` may name as its writer.
 *
 * **The journal's, not an account's**: one list, whatever account a card is on (a card copied to another account keeps
 * its source). **A card holds the id**, so a rename here is a rename on every card, by one UPDATE of one row.
 *
 * Stamps and ids arrive as arguments — this layer has no clock and makes no id (rule 8).
 */

/** A change the table would refuse, said first and in words: a name already taken, a source still in use. */
export class AiSourceRefused extends WriteRefused {
  override name = 'AiSourceRefused'
}

const COLUMNS = 'id, name, hidden, created_at, updated_at'

/** Cards that name a source, deleted ones too: a deleted card is restored whole (D-218), so it names its source still. */
const IN_USE = '(SELECT COUNT(*) FROM cards c WHERE c.author_source_id = ai_sources.id)' // cards-visibility: counted whole, on purpose

/** Every source, hidden ones too, each with how many cards name it — by name, as a list he picks from is read. */
export function listAiSources(db: Db): AiSourceInUse[] {
  const rows = db.prepare(`SELECT ${COLUMNS}, ${IN_USE} AS cards FROM ai_sources ORDER BY name, id`).all() as (Record<string, unknown> & { cards: number })[]
  return rows.map(({ cards, ...row }) => ({ ...AiSourceSchema.parse(row), cards }))
}

export function getAiSource(db: Db, id: string): AiSourceInUse | null {
  return listAiSources(db).find((source) => source.id === id) ?? null
}

/** Every source as a backup holds it — no counts, ordered by id so two backups of one journal are byte-equal. */
export function listAllAiSources(db: Db): AiSource[] {
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM ai_sources ORDER BY id`).all()
  return rows.map((row) => AiSourceSchema.parse(row))
}

/** The source a name names, without regard to case (the column is `NOCASE`) — other than `except`. */
function named(db: Db, name: string, except: string | null): AiSource | null {
  const row: unknown = db.prepare(`SELECT ${COLUMNS} FROM ai_sources WHERE name = ? AND id IS NOT ?`).get(name, except)
  return row === undefined ? null : AiSourceSchema.parse(row)
}

function assertNameFree(db: Db, name: string, except: string | null): void {
  const taken = named(db, name, except)
  if (taken === null) return
  throw new AiSourceRefused(`There is already a source named ${taken.name}${taken.hidden === 1 ? ' (hidden)' : ''}: a name is used once, whatever its capitals`)
}

/** A source as it is, by a create or a restore. Through the schema first. */
export function putBackAiSource(db: Db, source: AiSource): AiSource {
  const row = AiSourceSchema.parse(source)
  db.prepare(`INSERT INTO ai_sources (${COLUMNS}) VALUES (@id, @name, @hidden, @created_at, @updated_at)`).run(row)
  return row
}

export function createAiSource(db: Db, id: string, name: string, at: string): AiSource {
  return db.transaction((): AiSource => {
    assertNameFree(db, name, null)
    return putBackAiSource(db, { id, name, hidden: 0, created_at: at, updated_at: at })
  })()
}

/** Rename it, hide it or show it again. The id never moves — the cards hold it — so a rename is seen on every card. */
export function updateAiSource(db: Db, id: string, patch: { readonly name?: string | undefined; readonly hidden?: 0 | 1 | undefined }, at: string): AiSource | null {
  return db.transaction((): AiSource | null => {
    const current = getAiSource(db, id)
    if (current === null) return null
    if (patch.name !== undefined) assertNameFree(db, patch.name, id)
    const next = AiSourceSchema.parse({ id, name: patch.name ?? current.name, hidden: patch.hidden ?? current.hidden, created_at: current.created_at, updated_at: at })
    db.prepare('UPDATE ai_sources SET name = @name, hidden = @hidden, updated_at = @updated_at WHERE id = @id').run(next)
    return next
  })()
}

/**
 * **Delete a source no card names.** One a card names — a deleted card too — is refused here in words, and by the
 * table's foreign key if anything calls past this: it can be hidden, never deleted (owner's rule).
 */
export function deleteAiSource(db: Db, id: string): AiSourceInUse | null {
  return db.transaction((): AiSourceInUse | null => {
    const current = getAiSource(db, id)
    if (current === null) return null
    if (current.cards > 0) throw new AiSourceRefused(`${current.name} is named on ${String(current.cards)} card(s), so it cannot be deleted. Hide it instead.`)
    db.prepare('DELETE FROM ai_sources WHERE id = ?').run(id)
    return current
  })()
}

/** A restore replaces every source. Its cards went with their accounts a moment ago, so nothing names one. */
export function deleteEveryAiSource(db: Db): number {
  return db.prepare('DELETE FROM ai_sources').run().changes
}

/** Whether there is such a source — what a card write is checked against, so an unknown id is a sentence and not an SQL error. */
export function hasAiSource(db: Db, id: string): boolean {
  return db.prepare('SELECT 1 FROM ai_sources WHERE id = ?').get(id) !== undefined
}
