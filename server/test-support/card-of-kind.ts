import { getCardKind } from '../../shared/card-kinds/index.ts'
import type { CardKindDefinition } from '../../shared/card-kinds/types.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { Db } from '../db/connection.ts'
import { createCard } from '../repository/cards.ts'
import { makeCardOfKind } from './fixtures.ts'

/**
 * **A legal card of any kind, written with the card its required link names** (LIVE-1, 0057) — a #live is a moment of a
 * #trade, and its `live_of_card_id` must name a real one of the same account, so `makeCardOfKind` alone cannot build it.
 * `parents` lends a card already written for that link (one of every kind in turn, say); otherwise one is written first.
 * Read off the registry (`liveOf`), so no kind is named here.
 */
export function insertCardOfKind(db: Db, accountId: string, kind: CardKindDefinition, parents: ReadonlyMap<string, Card> = new Map()): Card {
  if (kind.liveOf === null) return createCard(db, makeCardOfKind(accountId, kind), { by: 'owner' })
  const parent = parents.get(kind.liveOf) ?? createCard(db, makeCardOfKind(accountId, getCardKind(kind.liveOf)), { by: 'owner' })
  return createCard(db, makeCardOfKind(accountId, kind, { live_of_card_id: parent.id, attached_to_card_id: parent.id }), { by: 'system' })
}
