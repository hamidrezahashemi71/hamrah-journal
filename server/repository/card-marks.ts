import type { Card } from '../../shared/schemas/card.ts'
import { marksMisfit, type Marks } from '../../shared/text-marks/marks.ts'
import type { Db } from '../db/connection.ts'
import { visible } from './card-visibility.ts'
import { getCard } from './cards.ts'
import { refuseOwnerOnTwinCard } from './mechanical-refusals.ts'
import { WriteRefused } from './refusals.ts'

/** Marks that do not fit the card's text as it is now, or were measured on a text since edited (another tab's save). */
export class MarksRefused extends WriteRefused {
  override name = 'MarksRefused'
}

/**
 * **His marks on a card's text** (READ-1, 0058) — the one writer of `cards.body_marks` besides `updateCard`, which moves
 * them with an edit of the text (`withMarksFollowing`). **Presentation, not an edit**, as ★ is (D-594): `updated_at`
 * stays and the history has nothing to record. A list that does not fit the text is refused by name; an empty one is
 * stored as none. A card in the bin is not marked (null), and a mechanical card is the player's (SIM-4).
 *
 * **`measuredOn` is the text the offsets were counted in** — the card's body as the read screen drew it. Another than the
 * body now is refused, though the marks would still fit its length: they would land on other words
 * (`data-integrity-reviewer`, READ-1's M1).
 */
export function setMarks(db: Db, cardId: string, marks: Marks | null, measuredOn: string): Card | null {
  refuseOwnerOnTwinCard(db, cardId, 'owner')
  const card = getCard(db, cardId)
  if (card === null) return null
  if (card.body !== measuredOn) throw new MarksRefused('the text has changed since these marks were set — read the card again')
  const stored = marks === null || marks.length === 0 ? null : marks
  const misfit = marksMisfit(card.body, stored)
  if (misfit !== null) throw new MarksRefused(misfit)
  db.prepare(`UPDATE cards SET body_marks = ? WHERE id = ? AND ${visible('live')}`).run(stored === null ? null : JSON.stringify(stored), cardId)
  return getCard(db, cardId)
}
