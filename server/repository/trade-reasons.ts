import type { CardKindId } from '../../shared/card-kinds/types.ts'
import type { Db } from '../db/connection.ts'
import { visible } from './card-visibility.ts'

/**
 * **Whether each of these tickets' live cards holds a reason** (5L-B) — what the live guard asks before it reminds him
 * to write one (R17), and what the day's summary counts (R18). The guard's one read of a card, and of nothing on it
 * but whether the note is empty: no figure of a card is ever read into the guard's (D-388, Addendum B §3).
 *
 * `kind` is the caller's, from the registry — this file names none. A ticket no live card of that kind holds is absent
 * from the answer: a card he deleted is not one he is asked about.
 */
export function listReasonsByTicket(db: Db, accountId: string, kind: CardKindId, tickets: readonly string[]): Map<string, boolean> {
  if (tickets.length === 0) return new Map()
  const rows = db
    .prepare(
      `SELECT mt5_ticket, TRIM(body) <> '' AS has_reason FROM cards
        WHERE account_id = ? AND kind = ? AND mt5_ticket IN (${tickets.map(() => '?').join(', ')}) AND ${visible('live')}`,
    )
    .all(accountId, kind, ...tickets) as { mt5_ticket: string; has_reason: number }[]
  return new Map(rows.map((row) => [row.mt5_ticket, row.has_reason === 1]))
}
