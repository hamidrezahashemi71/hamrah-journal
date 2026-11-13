import { CARD_KIND_LIST } from '../../shared/card-kinds/index.ts'
import { OrderTypeSchema, type OrderType } from '../../shared/schemas/order-type.ts'
import type { Db } from '../db/connection.ts'
import { appendRevision, type WrittenBy } from './card-revisions.ts'
import { visible } from './card-visibility.ts'
import { getCard } from './cards.ts'

/**
 * **The one write that puts an order type on a `#trade` already in the journal** (GREEN-4, 0069, D-983) — a trade
 * written before 0069, or one he typed and then linked to its deal, whose opening deal a sync has just read again with
 * its order. A trade the sync *creates* takes its order type with the card (`propose.ts`); this is only for the ones
 * already there — the owner's plan-mode ruling: past trades filled from the terminal's history as their days are read.
 *
 * **Empty → value, once** (`card-closed-volume.ts`'s pattern, D-497): the UPDATE names the account and the deal's ticket
 * and says `IS NULL`, so a trade that holds an order type is never written again, and a deal's type only ever lands on
 * the card that holds that deal's ticket. A deleted trade is not written (`visible('live')`). `updated_at` moves and a
 * revision is appended, as for every other blank fill — the row did change.
 */
const HOLDS_AN_ORDER_TYPE = CARD_KIND_LIST.filter((kind) => Object.hasOwn(kind.schema.shape, 'order_type')).map((kind) => `'${kind.id}'`).join(', ')

export interface OrderTypeFill {
  /** The opening deal the card must hold — `DEAL:<n>`. */
  readonly ticket: string
  readonly order_type: OrderType
}

/** One transaction for the whole list. Returns how many cards were written — a trade already stamped counts as none. */
export function fillOrderTypes(db: Db, accountId: string, fills: readonly OrderTypeFill[], updatedAt: string, written: WrittenBy): number {
  // The cards to write, chosen once here; the UPDATE writes exactly these by id, each with its revision beside it.
  const targets = db.prepare(
    `SELECT id FROM cards
      WHERE account_id = @accountId AND mt5_ticket = @ticket AND kind IN (${HOLDS_AN_ORDER_TYPE})
        AND order_type IS NULL AND ${visible('live')}`,
  )
  const write = db.prepare(
    `UPDATE cards SET order_type = @orderType, updated_at = @updatedAt
      WHERE id = @id AND order_type IS NULL AND ${visible('live')}`,
  )
  return db.transaction((): number => {
    let count = 0
    for (const one of fills) {
      // Through the schema first: a word the table would refuse is a refusal here, by name, before anything is written.
      const orderType = OrderTypeSchema.parse(one.order_type)
      const before = (targets.all({ accountId, ticket: one.ticket }) as { id: string }[]).flatMap(({ id }) => getCard(db, id) ?? [])
      for (const card of before) {
        if (write.run({ id: card.id, updatedAt, orderType }).changes !== 1) continue
        count += 1
        const after = getCard(db, card.id)
        if (after !== null) appendRevision(db, { card: after, written, at: updatedAt, before: card })
      }
    }
    return count
  })()
}
