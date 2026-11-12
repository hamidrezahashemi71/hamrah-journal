import { getCardKind } from '../../shared/card-kinds/index.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { remapBlocks } from '../../shared/text-blocks/blocks.ts'
import { remapMarks } from '../../shared/text-marks/marks.ts'
import type { Db } from '../db/connection.ts'
import { CardNotEditable } from './card-refusals.ts'

/**
 * **How a card's text is written, beside the columns `updateCard` writes** (READ-1, NOTE-1A; D-913, D-965, D-966).
 *
 * Three rules a save of the text keeps, whoever calls `updateCard` (D-087): the marks and paragraphs follow an edit of
 * the words unless the save names them; a kind the editor does not write never has them set by a save; and the editor's
 * seal is diffed against what the history last recorded, so the autosaves between two seals leave no row of their own
 * and the seal's one row reads from the text before them.
 */

/** A patch to a kind the editor does not write that names its marks or paragraphs — even as none — is refused by name. */
export function refuseOtherWriting(card: Card | null, patch: Readonly<Record<string, unknown>>): Card | null {
  if (card === null || getCardKind(card.kind).writing === 'editor') return card
  const named = (['body_marks', 'body_blocks'] as const).filter((column) => column in patch)
  if (named.length > 0) {
    throw new CardNotEditable(`a ${getCardKind(card.kind).hashtag} card is not written in the editor — its ${named.join(' and ')} are not set by a save`)
  }
  return card
}

/**
 * **His marks and paragraphs follow his text** (READ-1, 0058; NOTE-1A, 0066): an edit of `body` that does not name them
 * moves them after it (`remapMarks`, `remapBlocks`), in the same row the UPDATE writes — so every caller of `updateCard`
 * leaves both fitting. The editor names them, and what it sends is what it saw: they are kept as sent.
 * `body-writers.test.ts` holds that nothing else writes `body`.
 */
export function withTextFollowing<Row extends Pick<Card, 'body' | 'body_marks' | 'body_blocks'>>(current: Card, merged: Row, patch: Readonly<Record<string, unknown>>): Row {
  if (merged.body === current.body) return merged
  return {
    ...merged,
    ...('body_marks' in patch ? {} : { body_marks: remapMarks(current.body, merged.body, current.body_marks) }),
    ...('body_blocks' in patch ? {} : { body_blocks: remapBlocks(current.body, merged.body, current.body_blocks) }),
  }
}

/**
 * **The text the history last recorded** — the newest revision that names `body`, as it stored it. Every card has its
 * revision 0 (0037's backfill; a restore's fallback, D-605), which names the text unless it was empty, so a card with
 * revisions and none naming it was created empty. Null: no revision at all — nothing to read, so nothing is assumed.
 */
export function recordedBody(db: Db, cardId: string): string | null {
  // Newest first by the row's own id: a restore's fallback revision 0 (a file that held none) is written after the file's
  // rows and holds the text as restored, so it is the newest record (`data-integrity-reviewer`'s m1) — `seq` would not say so.
  const rows = db.prepare('SELECT changes FROM card_revisions WHERE card_id = ? ORDER BY id DESC').all(cardId) as { changes: string }[]
  if (rows.length === 0) return null
  for (const row of rows) {
    const named = (JSON.parse(row.changes) as { field: string; to: unknown }[]).find((change) => change.field === 'body')
    if (named !== undefined) return typeof named.to === 'string' ? named.to : ''
  }
  return ''
}

/**
 * **What a save of an editor kind is diffed against** (D-966): the card as it is, but with the text the history last
 * recorded. Autosave writes the text and no revision; the next save or close — the seal — then records, in one row, the
 * text from before the autosaves to the text now. A seal that never came (a crash, a dropped request) is made up by the
 * next one, which reads from the same recorded text. Any other kind is diffed against the row as it is, as always.
 */
export function revisionBefore(db: Db, current: Card): Card {
  if (getCardKind(current.kind).writing !== 'editor') return current
  const body = recordedBody(db, current.id)
  return body === null || body === current.body ? current : { ...current, body }
}
