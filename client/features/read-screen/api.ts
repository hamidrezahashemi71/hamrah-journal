import type { Marks } from '../../../shared/text-marks/marks.ts'
import { announced } from '../../app/dayChanged.ts'
import { api } from '../../app/rpc.ts'
import { unwrap } from '../../app/useResource.ts'

/**
 * **His marks on a card's text, written whole** (READ-1) — `PUT /api/cards/:id/marks`, not an edit of the card (no
 * revision, as ★). Announced, so the day re-reads and the feed shows them (ruling (a)); none left is `null`. `body` is the
 * text the offsets were counted in — refused if the card's text has changed since (another tab's save).
 */
export async function saveMarks(cardId: string, marks: Marks, body: string): Promise<void> {
  await announced(unwrap<{ body_marks: Marks | null }>(await api.api.cards[':id'].marks.$put({ param: { id: cardId }, json: { marks: marks.length === 0 ? null : [...marks], body } })))
}
