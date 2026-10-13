import type { Card } from '../../shared/schemas/card.ts'
import type { Db } from '../db/connection.ts'
import { cardOfRow, COLUMNS, ORDER } from './card-columns.ts'
import { visible } from './card-visibility.ts'

/**
 * **The live trades recorded from any of these plans — on whatever day they are filed.** A plan written on Monday may
 * fill on Tuesday, and Monday's review asks what became of it. Account-scoped and live-only, as every read across a
 * link is (`listSettlingCards`). Names no kind: which cards are recorded from a plan is the column's fact.
 */
export function listRecordedFrom(db: Db, accountId: string, planIds: readonly string[]): Card[] {
  if (planIds.length === 0) return []
  const rows: unknown[] = db
    .prepare(
      `SELECT ${COLUMNS} FROM cards
        WHERE account_id = ? AND from_plan_card_id IN (${planIds.map(() => '?').join(', ')}) AND ${visible('live')} ${ORDER}`,
    )
    .all(accountId, ...planIds)
  return rows.map((row) => cardOfRow(row))
}
