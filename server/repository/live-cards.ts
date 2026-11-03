import type { CardKindId } from '../../shared/card-kinds/types.ts'
import { CardSchema, type Card } from '../../shared/schemas/card.ts'
import type { Db } from '../db/connection.ts'
import { nextSortIndex } from '../domain/ordering.ts'
import { createCard, getMaxSortIndex } from './cards.ts'

/**
 * **A #live card, written** (LIVE-1, 0057) — the moment of an open trade that his save just was. Only `live-moment.ts`
 * calls this, from his two write routes (`card-write-routes.ts`'s patch, `card-image-routes.ts`'s upload), inside
 * the save's own transaction; nothing a sync or the guard runs reaches it.
 *
 * Written by the journal, so its revision 0 is `system` («سامانه») — never `owner`, as `createCardNow` would stamp it:
 * it is a draft until he touches it (UI_DESIGN_SYSTEM §9 P5), and "touched" is a revision of his after this one. Filed at
 * the moment of the save, on the journal day of that moment (rule 3); drawn under its trade (`attached_to_card_id`
 * is its `live_of_card_id`, as 0057's CHECK requires).
 */
export interface LiveMoment {
  readonly trade: Card
  readonly kind: CardKindId
  readonly revisionId: number
  readonly body: string
  /** The save's instant, with its offset, and the journal day it falls on. */
  readonly at: string
  readonly day: string
  readonly id: string
}

export function createLiveCard(db: Db, moment: LiveMoment): Card {
  const card = CardSchema.parse({
    id: moment.id,
    account_id: moment.trade.account_id,
    day: moment.day,
    kind: moment.kind,
    occurred_at: moment.at,
    timeframe: null,
    body: moment.body,
    profit_minor: null,
    loss_minor: null,
    live_of_card_id: moment.trade.id,
    live_revision_id: moment.revisionId,
    attached_to_card_id: moment.trade.id,
    sort_index: nextSortIndex(getMaxSortIndex(db, moment.trade.account_id, moment.day)),
    created_at: moment.at,
    updated_at: moment.at,
  })
  return createCard(db, card, { by: 'system' })
}
