import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import type { Db } from '../db/connection.ts'
import { visible } from './card-visibility.ts'

/**
 * **Cards named by their reference ids, for a reader that writes figures beside them** (SCAN-1 commit 4, D-1194) — reads
 * only, live cards only, and nothing of a card but its id and its ref: no text of his can come back through here.
 */
const marks = (values: readonly unknown[]): string => values.map(() => '?').join(', ')

/** Each live card's ref, by its id — a card with none (written before refs) is left out. */
export function refsOfCards(db: Db, accountId: string, ids: readonly string[]): ReadonlyMap<string, string> {
  if (ids.length === 0) return new Map()
  const rows = db
    .prepare(`SELECT id, ref FROM cards WHERE account_id = ? AND id IN (${marks(ids)}) AND ref IS NOT NULL AND ${visible('live')}`)
    .all(accountId, ...ids) as { id: string; ref: string }[]
  return new Map(rows.map((row) => [row.id, row.ref]))
}

/** What a position's #trade and its plan are called. */
export interface PositionRefs {
  readonly tradeRef: string | null
  readonly planRef: string | null
}

/**
 * **The #trade a MetaTrader position was recorded as, and the plan it came from** — by the position's own ticket
 * (`mt5_position_ticket`), the first leg when a pyramid's legs share it; the kind asked of the registry. A position no live
 * #trade holds is absent from the answer.
 */
export function positionRefsOf(db: Db, accountId: string, tickets: readonly string[]): ReadonlyMap<string, PositionRefs> {
  if (tickets.length === 0) return new Map()
  const rows = db
    .prepare(
      `SELECT trade.mt5_position_ticket AS ticket, trade.ref AS trade_ref, plan.ref AS plan_ref
         FROM cards AS trade
         LEFT JOIN cards AS plan ON plan.id = trade.from_plan_card_id AND ${visible('live', 'plan')}
        WHERE trade.account_id = ? AND trade.kind = ? AND trade.mt5_position_ticket IN (${marks(tickets)}) AND ${visible('live', 'trade')}
        ORDER BY COALESCE(trade.leg_index, 1) DESC, unixepoch(trade.occurred_at, 'subsec') DESC, trade.sort_index DESC, trade.id DESC`,
    )
    .all(accountId, CARD_KINDS.TRADE.id, ...tickets) as { ticket: string; trade_ref: string | null; plan_ref: string | null }[]
  // Ordered last leg first (then latest, then lowest in the day's list), so the first leg is the one each ticket keeps.
  return new Map(rows.map((row) => [row.ticket, { tradeRef: row.trade_ref, planRef: row.plan_ref }]))
}
