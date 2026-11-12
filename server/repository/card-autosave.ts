import { getCardKind } from '../../shared/card-kinds/index.ts'
import { CardSchema, type Card } from '../../shared/schemas/card.ts'
import type { Blocks } from '../../shared/text-blocks/blocks.ts'
import type { Marks } from '../../shared/text-marks/marks.ts'
import type { Db } from '../db/connection.ts'
import { CardNotEditable } from './card-refusals.ts'
import { visible } from './card-visibility.ts'
import { getCard } from './cards.ts'
import { refuseOwnerOnTwinCard } from './mechanical-refusals.ts'

/** A card's text as the editor holds it: the words, his marks on them, and what each paragraph is. */
export interface CardText {
  readonly body: string
  readonly body_marks: Marks | null
  readonly body_blocks: Blocks | null
}

/** One stored spelling of a list: none is null, and each entry's keys in one order. */
const spelled = (list: readonly object[] | null): string =>
  list === null || list.length === 0 ? 'null' : JSON.stringify(list.map((entry) => Object.fromEntries(Object.entries(entry).sort(([a], [b]) => a.localeCompare(b)))))

/** Whether two texts are the same — the words exactly, the marks and paragraphs as stored. */
export function sameText(a: CardText, b: CardText): boolean {
  return a.body === b.body && spelled(a.body_marks) === spelled(b.body_marks) && spelled(a.body_blocks) === spelled(b.body_blocks)
}

/**
 * **The editor's autosave** (NOTE-1A, the brief's item 2; D-966) — the one writer of a card's text that leaves **no
 * revision**: the text between two seals is not history, and the seal (`updateCard`, diffed by `revisionBefore`) records
 * it in one row. It writes the three text columns and `updated_at` (the row did change), nothing else, on a live card of a
 * kind the editor writes; a mechanical card is the player's (SIM-4), as every owner write is refused there.
 *
 * **It never overwrites what it did not read.** `expected` is the text the editor last read or wrote; the card holding
 * another — a save in another tab, his marks set on the read screen — answers `'changed'` and nothing is written. The
 * editor stops autosaving and keeps his words on screen and in its draft.
 *
 * Null: no live card by this id (the bin included).
 */
export function autosaveText(db: Db, cardId: string, text: CardText, expected: CardText, updatedAt: string): Card | 'changed' | null {
  refuseOwnerOnTwinCard(db, cardId, 'owner')
  const card = getCard(db, cardId)
  if (card === null) return null
  if (getCardKind(card.kind).writing !== 'editor') {
    throw new CardNotEditable(`a ${getCardKind(card.kind).hashtag} card is not written in the editor, so it is never autosaved`)
  }
  if (!sameText(card, expected)) return 'changed'
  const next = CardSchema.parse({ ...card, body: text.body, body_marks: text.body_marks, body_blocks: text.body_blocks, updated_at: updatedAt }) // the text fits, or nothing is written
  db.prepare(`UPDATE cards SET body = @body, body_marks = @body_marks, body_blocks = @body_blocks, updated_at = @updated_at WHERE id = @id AND ${visible('live')}`).run({
    id: cardId,
    body: next.body,
    body_marks: next.body_marks === null ? null : JSON.stringify(next.body_marks),
    body_blocks: next.body_blocks === null ? null : JSON.stringify(next.body_blocks),
    updated_at: next.updated_at,
  })
  return next
}
