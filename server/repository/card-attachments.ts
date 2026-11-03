import type { Card } from '../../shared/schemas/card.ts'
import type { Db } from '../db/connection.ts'
import { visible } from './card-visibility.ts'
import { refuseOwnerOnTwinCard } from './mechanical-refusals.ts'

/**
 * **One card drawn under another** (LIVE-1 AMENDMENT A, 0057) — the one writer of `cards.attached_to_card_id` besides a
 * #live's birth, and of `live_revision_id` besides it. **Structure, not an edit**, as ★ is (D-594): `updated_at` stays,
 * and FIELD-1E's history has nothing to record — the link a drop sets is written by its own writer and is a line of the
 * history (`attach-routes.ts`). Whether a drop is allowed is `shared/attach/rules.ts`'s; this only writes.
 */

/** Draw `cardId` under `parentId`, or under nothing (null). A card in the bin is not moved (false). */
export function setAttachedTo(db: Db, cardId: string, parentId: string | null): boolean {
  refuseOwnerOnTwinCard(db, cardId, 'owner') // a mechanical card is the player's record (SIM-4)
  return db.prepare(`UPDATE cards SET attached_to_card_id = ? WHERE id = ? AND ${visible('live')}`).run(parentId, cardId).changes === 1
}

/**
 * **The ids from `cardId` up through its parents** — itself first, then what it is drawn under, and so on. In every
 * state, unfiltered: a loop is a loop whether a card in it is in the bin or not (`cards-visibility.test.ts`). Bounded,
 * so a loop a damaged row made cannot run for ever.
 */
export function attachmentChain(db: Db, cardId: string): string[] {
  const rows = db
    .prepare(
      `WITH RECURSIVE chain(id, parent, depth) AS (
         SELECT id, attached_to_card_id, 0 FROM cards WHERE id = ?
         UNION ALL
         SELECT up.id, up.attached_to_card_id, chain.depth + 1 FROM cards AS up JOIN chain ON up.id = chain.parent WHERE chain.depth < 64
       ) SELECT id FROM chain ORDER BY depth`,
    )
    .all(cardId) as { id: string }[]
  return rows.map((row) => row.id)
}

/**
 * **A restore's second pass** (LIVE-1, replacing deferred keys — `scope-warden`): every card went in with these two
 * NULL, because either may name a card or a revision put back after it; now that all are in, each is written as the
 * file has it. A `live_revision_id` is kept only when the file held that revision OF the #live's trade — one it lacked
 * stays NULL (D-605), and the #live keeps its own text.
 */
export function putBackNesting(db: Db, cards: readonly Card[]): void {
  const attach = db.prepare('UPDATE cards SET attached_to_card_id = ? WHERE id = ?')
  const revision = db.prepare(
    `UPDATE cards SET live_revision_id = (SELECT r.id FROM card_revisions AS r WHERE r.id = @revision AND r.card_id = @trade) WHERE id = @id`,
  )
  for (const card of cards) {
    if (card.attached_to_card_id !== null) attach.run(card.attached_to_card_id, card.id)
    if (card.live_revision_id !== null && card.live_of_card_id !== null) revision.run({ revision: card.live_revision_id, trade: card.live_of_card_id, id: card.id })
  }
}

/** A card as a restore first writes it: the two links that may point ahead, held back for `putBackNesting`. */
export function unnested(card: Card): Card {
  return { ...card, attached_to_card_id: null, live_revision_id: null }
}
