import type { Card } from '../../shared/schemas/card.ts'
import type { Db } from '../db/connection.ts'
import { cardOfRow, COLUMNS, ORDER } from './card-columns.ts'
import { visible } from './card-visibility.ts'

/**
 * **His closed positions whose MetaTrader entry falls in a stretch of the broker clock** (SIG-C item 2, D-887) — the
 * trades a shadow signal may be matched to. Names no kind: a closed position is the card whose excursion facts give its
 * average exit (written once its last close is in, `excursion.ts`), with the entry deal's broker time, its side, entry
 * and volume. Live cards only — a trade in the bin is not reconciled while it is there.
 *
 * Both bounds inclusive, as MetaTrader's `YYYY-MM-DDTHH:MM:SS` text, which orders as time does.
 */
export function listClosedPositionsBetween(db: Db, accountId: string, fromBrokerTime: string, toBrokerTime: string): Card[] {
  const rows: unknown[] = db.prepare(`
    SELECT ${COLUMNS} FROM cards
    WHERE account_id = ? AND ${visible('live')} AND avg_exit_price_scaled IS NOT NULL AND direction IS NOT NULL
      AND entry_price_scaled IS NOT NULL AND volume_lots_hundredths IS NOT NULL AND symbol IS NOT NULL
      AND mt5_broker_time BETWEEN ? AND ? ${ORDER}`).all(accountId, fromBrokerTime, toBrokerTime)
  return rows.map((row) => cardOfRow(row))
}
