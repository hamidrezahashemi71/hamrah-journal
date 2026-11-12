import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import { firstFreeRef } from '../../shared/card-ref/ref.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { Db } from '../db/connection.ts'
import { cardOfRow, COLUMNS } from './card-columns.ts'
import { visible } from './card-visibility.ts'

/**
 * **A card's reference id, written once** (NOTE-1B, D-975) — `N-7K3QM`, its kind's letter and its uuid's lowest digits
 * (`shared/card-ref/ref.ts`), unique in the journal (`idx_cards_ref`).
 */

/**
 * Whether any card holds `ref` — deleted ones too (they keep theirs, and come back from the bin with it) and every
 * account's (unique per journal). The one read of `cards` here that is not `visible`: a ref in the bin is still taken.
 */
function refTaken(db: Db, ref: string): boolean {
  return db.prepare('SELECT 1 FROM cards WHERE ref = ?').get(ref) !== undefined
}

/**
 * **The ref a new row is written with** — called by `createCard`, the one INSERT. A restore's row keeps the ref its file
 * recorded (`asRecorded`); every other write — a form, a sync, a copy, the simulator — gets the shortest free one, so a
 * ref sent along with a card (a copy spreads its source) is never taken over.
 */
export function withRef(db: Db, row: Card, asRecorded: boolean): Card {
  if (asRecorded && row.ref !== null) return row
  return { ...row, ref: firstFreeRef(CARD_KINDS[row.kind].refLetter, row.id, (ref) => refTaken(db, ref)) }
}

/** **The live card a ref names in one account** — what «گفت‌وگو» resolves `#N-7K3QM` to; null for none, the bin, or another account's. */
export function getCardByRef(db: Db, accountId: string, ref: string): Card | null {
  const row: unknown = db.prepare(`SELECT ${COLUMNS} FROM cards WHERE ref = ? AND account_id = ? AND ${visible('live')}`).get(ref, accountId)
  return row === undefined ? null : cardOfRow(row)
}
