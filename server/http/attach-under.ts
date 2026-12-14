import type { AttachFacts, AttachRefusal } from '../../shared/attach/rules.ts'
import { movesInDay } from '../../shared/card-kinds/index.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { Db } from '../db/connection.ts'
import { decideAttach } from '../domain/attach/decide.ts'
import { attachmentChain, setAttachedTo } from '../repository/card-attachments.ts'
import { kindsUnder } from '../repository/card-feed-place.ts'
import { linkTradeToPlan } from '../repository/card-link.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import * as cards from '../repository/cards.ts'

/**
 * **One card drawn under an older one, written — the one sequence** (UX-12 item 7, D-1115): his drag and his «…» (`PUT
 * …/attachment`), a card made under another (`POST /api/cards` with `under_card_id`) and a duplicated plan all run it, inside
 * their own transaction. The decision is the domain's (`decideAttach`); this reads what it needs and writes what it says: the
 * link the two kinds share, by its own writer, as a line of the history by him — then where the card is drawn.
 *
 * **It throws, never answers a refusal** (data-integrity-reviewer): a returned sentinel would let the caller's transaction
 * commit the card it had just written. A child that is not live is a defect of the caller's, and throws as one.
 */
export class UnderRefused extends Error {
  override name = 'UnderRefused'
  readonly refusal: AttachRefusal
  constructor(refusal: AttachRefusal) {
    super(`this card cannot be drawn under that one: ${refusal}`)
    this.refusal = refusal
  }
}

/** Answers the child as it now stands. Call inside the caller's transaction. Only the attachment route's undo of a detach asks less than `whole`. */
export function attachUnder(db: Db, childId: string, parentId: string, at: string, asked: AttachFacts['asked'] = 'whole'): Card {
  const child = cards.getCard(db, childId)
  if (child === null) throw new Error(`the card ${childId} to be drawn under ${parentId} is not live`)
  const decision = decideAttach(child, cards.getCard(db, parentId), {
    parentChain: attachmentChain(db, parentId), day: cards.listCardsByDay(db, child.account_id, child.day), asked,
    carriesRecord: asked === 'undo' && ![child.kind, ...kindsUnder(db, child.id)].every(movesInDay),
  })
  if (decision.refusal !== null) throw new UnderRefused(decision.refusal)
  const { link } = decision
  if (link?.field === 'drawnFrom') cards.updateCard(db, link.cardId, { analysis_card_id: link.value }, at, BY_OWNER)
  if (link?.field === 'linkedFrom') linkTradeToPlan(db, link.cardId, link.value, at, BY_OWNER)
  if (!setAttachedTo(db, child.id, parentId)) throw new Error(`the card ${childId} was not drawn under ${parentId}`)
  const drawn = cards.getCard(db, childId)
  if (drawn === null) throw new Error(`the card ${childId} is gone`)
  return drawn
}

/** What every route answers a refusal with: 409, the reason beside the sentence, for the page to say in his words. */
export const refusedBody = (refusal: AttachRefusal) => ({ error: `this card cannot be drawn under that one: ${refusal}`, refusal }) as const
