import type { Card } from '../../shared/schemas/card.ts'
import type { Db } from '../db/connection.ts'
import { cardOfRow, COLUMNS, ORDER } from './card-columns.ts'
import { visible } from './card-visibility.ts'

/**
 * **The records "what he did with a shadow signal" is read from** (SIG-HIST-1 item 2, D-1074) — reads only; nothing here
 * writes, and nothing it reads is stored again. The derivation is `shared/edge-health/actions.ts`'s.
 */

const slots = (count: number): string => Array.from({ length: count }, () => '?').join(', ')

/** Statuses of an executor order that reached MetaTrader (0044): written or answered — never UNSENT, WOULD_PLACE, REFUSED. */
const SENT_STATUSES = ['SENT', 'PLACED', 'REMOVED', 'EXPIRED', 'FILLED'] as const

export interface PlanSent {
  readonly card_id: string
  readonly sent: boolean
  readonly filled: boolean
}

/**
 * For each plan made from a signal — in the bin too (a plan put there keeps its link, D-1052) — whether its order reached
 * MetaTrader (an executor order sent or answered, his «دستی گذاشتم» hold, or the plan's own ticket from the sync or the
 * executor) and whether an executor order of it filled.
 */
export function planSentFacts(db: Db, accountId: string, planIds: readonly string[]): PlanSent[] {
  if (planIds.length === 0) return []
  const rows = db.prepare(`
    SELECT c.id AS card_id,
      (c.mt5_ticket IS NOT NULL
        OR EXISTS (SELECT 1 FROM plan_hand_holds h WHERE h.card_id = c.id)
        OR EXISTS (SELECT 1 FROM executor_orders e WHERE e.plan_card_id = c.id AND e.status IN (${slots(SENT_STATUSES.length)}))) AS sent,
      EXISTS (SELECT 1 FROM executor_orders e WHERE e.plan_card_id = c.id AND e.status = 'FILLED') AS filled
    FROM cards c WHERE c.account_id = ? AND c.id IN (${slots(planIds.length)})`).all(...SENT_STATUSES, accountId, ...planIds) as { card_id: string; sent: number; filled: number }[]
  return rows.map((row) => ({ card_id: row.card_id, sent: row.sent === 1, filled: row.filled === 1 }))
}

/**
 * His live cards of `tradeKind` on the account that a signal may be his trade of: those recorded from one of `planIds`,
 * those named by a stored reconciliation (`tradeIds`), and those whose MetaTrader entry falls in `[fromBrokerTime,
 * toBrokerTime]` (MetaTrader's `YYYY-MM-DDTHH:MM:SS`, which orders as time does). The kind is the registry's, handed in
 * (CLAUDE.md rule 7).
 */
export function listSignalTrades(db: Db, accountId: string, tradeKind: string, window: { readonly from: string; readonly to: string }, planIds: readonly string[], tradeIds: readonly string[]): Card[] {
  const byPlan = planIds.length === 0 ? '' : ` OR from_plan_card_id IN (${slots(planIds.length)})`
  const byId = tradeIds.length === 0 ? '' : ` OR id IN (${slots(tradeIds.length)})`
  const rows: unknown[] = db.prepare(`
    SELECT ${COLUMNS} FROM cards
    WHERE account_id = ? AND kind = ? AND ${visible('live')} AND ((mt5_broker_time BETWEEN ? AND ?)${byPlan}${byId}) ${ORDER}`)
    .all(accountId, tradeKind, window.from, window.to, ...planIds, ...tradeIds)
  return rows.map((row) => cardOfRow(row))
}

/**
 * The latest MetaTrader time of any live card of the account on one broker day — a broker fact recorded then, so the
 * journal was recording his MetaTrader at that minute (`YYYY-MM-DDTHH:MM:SS`, or null).
 */
export function latestBrokerTimeOn(db: Db, accountId: string, brokerDay: string): string | null {
  const row = db.prepare(`SELECT MAX(mt5_broker_time) AS latest FROM cards WHERE account_id = ? AND ${visible('live')} AND substr(mt5_broker_time, 1, 10) = ?`)
    .get(accountId, brokerDay) as { latest: string | null }
  return row.latest
}
