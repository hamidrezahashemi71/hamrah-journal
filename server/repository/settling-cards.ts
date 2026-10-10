import { CardSchema, type Card } from '../../shared/schemas/card.ts'
import type { Db } from '../db/connection.ts'
import { COLUMNS, ORDER } from './card-columns.ts'
import { visible } from './card-visibility.ts'

/**
 * **The live cards that settle any of these cards — on whatever day they are filed** (UX-2, D-382).
 *
 * A closing deal's card is filed on its own day (D-335), so a trade held overnight is settled by a card the trade's
 * day read does not hold; this is the one query that brings it. Scoped to the account as well as to the ids — a link
 * never crosses accounts (`settlesLinkRefusal`), and a read should not depend on that having held. Deleted cards are
 * left out: a result he deleted is not in the balance either. Names no kind: which cards settle is the column's fact.
 *
 * In the order everything user-facing is read (`ORDER`), so partial closes come first to last.
 */
export function listSettlingCards(db: Db, accountId: string, cardIds: readonly string[]): Card[] {
  if (cardIds.length === 0) return []
  const rows: unknown[] = db
    .prepare(
      `SELECT ${COLUMNS} FROM cards
        WHERE account_id = ? AND settles_card_id IN (${cardIds.map(() => '?').join(', ')}) AND ${visible('live')} ${ORDER}`,
    )
    .all(accountId, ...cardIds)
  return rows.map((row) => CardSchema.parse(row))
}
