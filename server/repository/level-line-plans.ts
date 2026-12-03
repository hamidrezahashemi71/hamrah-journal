import type { Card } from '../../shared/schemas/card.ts'
import type { Db } from '../db/connection.ts'
import { cardOfRow, COLUMNS } from './card-columns.ts'
import { visible } from './card-visibility.ts'

/**
 * **What the plans file's two level lines are read from** (CHART-1, D-1128; the plan's §2.2) — the SQL, and nothing else;
 * which line is drawn is `shared/plan-lines/level-lines.ts`'s to judge. Never `listOpenPlans`: it drops a filled plan,
 * and a filled plan's invalidation is exactly what «I» is for.
 */

/** A live plan of the account with C or I switched on, its symbol, and what its two lines are drawn from — in the day's order. */
export interface LevelLinePlanRow {
  readonly id: string
  readonly symbol: string | null
  readonly occurred_at: string
  readonly direction: Card['direction']
  readonly invalidation_level_scaled: number | null
  readonly show_cancel: 0 | 1
  readonly show_invalidation: 0 | 1
}

export function listLevelLinePlans(db: Db, accountId: string): LevelLinePlanRow[] {
  return db
    .prepare(
      `SELECT c.id, c.symbol, c.occurred_at, c.direction, c.invalidation_level_scaled, l.show_cancel, l.show_invalidation
         FROM plan_chart_lines l JOIN cards c ON c.id = l.card_id
        WHERE c.account_id = ? AND (l.show_cancel = 1 OR l.show_invalidation = 1) AND ${visible('live', 'c')}
        ORDER BY c.occurred_at, c.id`,
    )
    .all(accountId) as LevelLinePlanRow[]
}

/** The live trades recorded from these plans (`from_plan_card_id` — a #trade's column alone, 0002's CHECK). */
export function listTradesFromPlans(db: Db, accountId: string, planIds: readonly string[]): Card[] {
  if (planIds.length === 0) return []
  const rows: unknown[] = db
    .prepare(`SELECT ${COLUMNS} FROM cards WHERE account_id = ? AND from_plan_card_id IN (${planIds.map(() => '?').join(', ')}) AND ${visible('live')}`)
    .all(accountId, ...planIds)
  return rows.map((row) => cardOfRow(row))
}
