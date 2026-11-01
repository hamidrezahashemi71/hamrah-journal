import { TagSchema, tagNamed, CardTagSchema, type CardTag, type Tag, type TagCreate, type TagPatch } from '../../shared/schemas/tag.ts'
import type { Db } from '../db/connection.ts'
import { refuseOwnerOnTwinCard } from './mechanical-refusals.ts'
import { getCard } from './cards.ts'
import { WriteRefused } from './refusals.ts'

/**
 * All SQL for `tags` and `card_tags` (migration 0036, FIELD-1D, D-593). **His tags are per account**, and never
 * deleted: archived, a tag leaves the pickers and stays on every card that carries it. **Tagging is not a card edit**
 * (D-594): nothing here moves a card's `updated_at`.
 *
 * The one writer of `card_tags` outside a restore, so it is here that a tag is held to cards of its own account
 * (scope-warden: no trigger). Stamps and ids arrive as arguments — this layer has no clock and makes no id (rule 8).
 */

/** A change the table would refuse, or the journal should: a name taken, a tag of another account, a card in the bin. */
export class TagRefused extends WriteRefused {
  override name = 'TagRefused'
}

const COLUMNS = 'id, account_id, name, colour, emoji, archived_at, sort_order, created_at'
const ORDER = 'ORDER BY sort_order, id'

const parseAll = (rows: unknown[]): Tag[] => rows.map((row) => TagSchema.parse(row))

/** An account's tags, archived ones too — in his order. A card's chips need an archived tag's name and colour. */
export function listTags(db: Db, accountId: string): Tag[] {
  return parseAll(db.prepare(`SELECT ${COLUMNS} FROM tags WHERE account_id = ? ${ORDER}`).all(accountId))
}

export function getTag(db: Db, id: string): Tag | null {
  const row: unknown = db.prepare(`SELECT ${COLUMNS} FROM tags WHERE id = ?`).get(id)
  return row === undefined ? null : TagSchema.parse(row)
}

/** Every tag as a backup holds it, ordered by id so two backups of one journal are byte-equal. */
export function listAllTags(db: Db): Tag[] {
  return parseAll(db.prepare(`SELECT ${COLUMNS} FROM tags ORDER BY id`).all())
}

/** A tag as it is, by a create or a restore. Through the schema first. */
export function putBackTag(db: Db, tag: Tag): Tag {
  const row = TagSchema.parse(tag)
  db.prepare(`INSERT INTO tags (${COLUMNS}) VALUES (@id, @account_id, @name, @colour, @emoji, @archived_at, @sort_order, @created_at)`).run(row)
  return row
}

function assertNameFree(db: Db, accountId: string, name: string, except: string | null): void {
  const taken = tagNamed(listTags(db, accountId), name, except)
  if (taken === undefined) return
  throw new TagRefused(`There is already a tag named ${taken.name}${taken.archived_at === null ? '' : ' (archived)'}: a name is used once, whatever its capitals`)
}

/** A new tag, last in his order. */
export function createTag(db: Db, accountId: string, id: string, input: TagCreate, at: string): Tag {
  return db.transaction((): Tag => {
    assertNameFree(db, accountId, input.name, null)
    const last = db.prepare('SELECT MAX(sort_order) AS n FROM tags WHERE account_id = ?').get(accountId) as { n: number | null }
    return putBackTag(db, { id, account_id: accountId, ...input, archived_at: null, sort_order: last.n === null ? 0 : last.n + 1, created_at: at })
  })()
}

/** Rename, recolour, change the emoji, archive or restore. The id never moves — cards hold it — so a rename is seen on every card. */
export function updateTag(db: Db, id: string, patch: TagPatch, at: string): Tag | null {
  return db.transaction((): Tag | null => {
    const current = getTag(db, id)
    if (current === null) return null
    if (patch.name !== undefined) assertNameFree(db, current.account_id, patch.name, id)
    const archived_at = patch.archived === undefined ? current.archived_at : patch.archived ? (current.archived_at ?? at) : null
    const next = TagSchema.parse({
      ...current,
      name: patch.name ?? current.name,
      colour: patch.colour ?? current.colour,
      emoji: patch.emoji === undefined ? current.emoji : patch.emoji,
      archived_at,
    })
    db.prepare('UPDATE tags SET name = @name, colour = @colour, emoji = @emoji, archived_at = @archived_at WHERE id = @id').run(next)
    return next
  })()
}

/** How many tags an account holds, archived ones too — the account's delete says it (rule 6, plan dialog Q4). */
export function countTagsOfAccount(db: Db, accountId: string): number {
  return (db.prepare('SELECT COUNT(*) AS n FROM tags WHERE account_id = ?').get(accountId) as { n: number }).n
}

/**
 * **The tags of each of a day's cards**, as ids in his order — one query for the whole day, as its images are read.
 * An empty list of cards is an empty answer, not `IN ()`.
 */
export function listTagIdsByCards(db: Db, cardIds: readonly string[]): Record<string, string[]> {
  const byCard: Record<string, string[]> = {}
  if (cardIds.length === 0) return byCard
  const rows = db
    .prepare(`SELECT ct.card_id, ct.tag_id FROM card_tags ct JOIN tags t ON t.id = ct.tag_id
               WHERE ct.card_id IN (${cardIds.map(() => '?').join(', ')}) ORDER BY ct.card_id, t.sort_order, t.id`)
    .all(...cardIds) as { card_id: string; tag_id: string }[]
  for (const row of rows) (byCard[row.card_id] ??= []).push(row.tag_id)
  return byCard
}

/**
 * **Replace a live card's tags with this set**, in one transaction. A tag that stays keeps the time it was added. Refused,
 * with nothing written: a card that is not live, a tag that is not this card's account's, and an archived tag the card
 * does not already carry — archived, it can be taken off a card and never put on one. Answers the ids in his order.
 */
export function setCardTags(db: Db, cardId: string, tagIds: readonly string[], at: string): string[] | null {
  refuseOwnerOnTwinCard(db, cardId, 'owner') // his tags never land on a mechanical card (SIM-4)
  return db.transaction((): string[] | null => {
    const card = getCard(db, cardId)
    if (card === null) return null
    const wanted = new Set(tagIds)
    const had = new Set(listTagIdsByCards(db, [cardId])[cardId] ?? [])
    const tags = new Map(listTags(db, card.account_id).map((tag) => [tag.id, tag]))
    for (const id of wanted) {
      const tag = tags.get(id)
      if (tag === undefined) throw new TagRefused('That tag is not one of this account’s')
      if (tag.archived_at !== null && !had.has(id)) throw new TagRefused(`The tag ${tag.name} is archived: restore it in Settings to put it on a card`)
    }
    const remove = db.prepare('DELETE FROM card_tags WHERE card_id = ? AND tag_id = ?')
    for (const id of had) if (!wanted.has(id)) remove.run(cardId, id)
    const add = db.prepare('INSERT INTO card_tags (card_id, tag_id, added_at) VALUES (?, ?, ?)')
    for (const id of wanted) if (!had.has(id)) add.run(cardId, id, at)
    return listTagIdsByCards(db, [cardId])[cardId] ?? []
  })()
}

/** Every card's tag as a backup holds it — deleted cards' too (restored whole, 14e), ordered so two backups are byte-equal. */
export function listAllCardTags(db: Db): CardTag[] {
  return db.prepare('SELECT card_id, tag_id, added_at FROM card_tags ORDER BY card_id, tag_id').all().map((row) => CardTagSchema.parse(row))
}

/** A card's tag as it is, by a restore — after its card and its tag. Through the schema first. */
export function putBackCardTag(db: Db, row: CardTag): void {
  db.prepare('INSERT INTO card_tags (card_id, tag_id, added_at) VALUES (@card_id, @tag_id, @added_at)').run(CardTagSchema.parse(row))
}
