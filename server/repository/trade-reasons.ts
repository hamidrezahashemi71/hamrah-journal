import type { CardKindId } from '../../shared/card-kinds/types.ts'
import type { TradeNotes } from '../../shared/live-guard/facts.ts'
import type { Db } from '../db/connection.ts'
import { visible } from './card-visibility.ts'

/**
 * **What each of these tickets' live cards still lacks of his own** (5L-B; session 6) — what the live guard asks before
 * it reminds him (R17), and what the day's summary counts (R18). The guard's one read of a card, and of nothing on it
 * but whether three answers are there: no figure of a card is ever read into the guard's (D-388, Addendum B §3).
 *
 * - `has_reason`: the note is not empty.
 * - `has_setup`: the card names a setup — its own, or, for a leg that names none, the one its pyramid's first leg
 *   names (`effectiveSetup`, said here in SQL: leg 1 is the live card whose ticket is the pyramid's id).
 * - `has_adherence`: "did I follow my plan?" is answered.
 * - `has_exit` (GREEN-3, D-687): no live `#result` settling it says only OTHER with an empty note — `exitWhyOf`
 *   (his `exit_why`, else MetaTrader's `exit_reason`) said in SQL. A null reason is not read, and not OTHER.
 *
 * `kind` is the caller's, from the registry — this file names none. A ticket no live card of that kind holds is absent
 * from the answer: a card he deleted is not one he is asked about.
 */
export function listNotesByTicket(db: Db, accountId: string, kind: CardKindId, tickets: readonly string[]): Map<string, TradeNotes> {
  if (tickets.length === 0) return new Map()
  const rows = db
    .prepare(
      `SELECT card.mt5_ticket,
              TRIM(card.body) <> '' AS has_reason,
              (card.setup_id IS NOT NULL OR EXISTS (
                 SELECT 1 FROM cards first
                  WHERE first.account_id = card.account_id AND first.kind = card.kind AND first.mt5_ticket = card.pyramid_id
                    AND first.setup_id IS NOT NULL AND ${visible('live', 'first')})) AS has_setup,
              card.plan_adherence IS NOT NULL AS has_adherence,
              NOT EXISTS (
                SELECT 1 FROM cards result
                 WHERE result.settles_card_id = card.id AND ${visible('live', 'result')}
                   AND COALESCE(result.exit_why, result.exit_reason) = 'OTHER' AND TRIM(result.body) = '') AS has_exit
         FROM cards card
        WHERE card.account_id = ? AND card.kind = ? AND card.mt5_ticket IN (${tickets.map(() => '?').join(', ')}) AND ${visible('live', 'card')}`,
    )
    .all(accountId, kind, ...tickets) as { mt5_ticket: string; has_reason: number; has_setup: number; has_adherence: number; has_exit: number }[]
  return new Map(rows.map((row) => [row.mt5_ticket, { has_reason: row.has_reason === 1, has_setup: row.has_setup === 1, has_adherence: row.has_adherence === 1, has_exit: row.has_exit === 1 }]))
}
