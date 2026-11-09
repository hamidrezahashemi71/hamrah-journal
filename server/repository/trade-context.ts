import { TradeContextRowSchema, type TradeContextRow } from '../../shared/schemas/trade-context.ts'
import type { Db } from '../db/connection.ts'
import { refuseOwnerOnTwinCard } from './mechanical-refusals.ts'

/**
 * **A #trade's five context answers** (migration 0060, SMB7-B, D-935).
 *
 * - **Written once.** `recordContextAnswers` inserts and never overwrites (`ON CONFLICT DO NOTHING`): a second submit
 *   changes nothing and says so, and the route answers it 409. The table's trigger refuses every UPDATE besides — the
 *   backstop, never the path. Nothing here updates or deletes a row: the card's permanent delete and the account's take
 *   them by cascade, and a card's delete is a mark that leaves them for its restore. `trade-context-frozen.test.ts` holds
 *   that no other file in `server/` writes to the table but to put back a restore's rows.
 * - **Not a save of the card**: no revision, no `updated_at`, and so never a #live (D-911) — the answers are neither
 *   his edit of the trade nor a moment of it.
 * - **His, never the mechanical player's**: an answer to a twin account's trade is refused (`refuseOwnerOnTwinCard`,
 *   SIM-4), as ★ and the tags are.
 * - Every row passes its schema both ways.
 */
const COLUMNS = ['card_id', 'account_id', 'fresh_move', 'volume', 'institutions', 'catalyst', 'strength', 'answered_at'].join(', ')
const VALUES = COLUMNS.split(', ').map((column) => `@${column}`).join(', ')

const rowOf = (row: unknown): TradeContextRow => TradeContextRowSchema.parse(row)

/** `RECORDED` when this was the trade's first set; `ALREADY` when it had one — and then nothing was written. */
export type ContextRecord = 'RECORDED' | 'ALREADY'

/** **The one write.** The route has already held the card (in the journal, a kind that asks, MetaTrader's). */
export function recordContextAnswers(db: Db, row: TradeContextRow): ContextRecord {
  refuseOwnerOnTwinCard(db, row.card_id, 'owner')
  const changes = db.prepare(`INSERT INTO trade_context_answers (${COLUMNS}) VALUES (${VALUES}) ON CONFLICT (card_id) DO NOTHING`).run(rowOf(row)).changes
  return changes === 1 ? 'RECORDED' : 'ALREADY'
}

/** The answers of the given cards — what the day read draws and `day.md` writes. A card never asked has none. */
export function contextAnswersOfCards(db: Db, cardIds: readonly string[]): TradeContextRow[] {
  if (cardIds.length === 0) return []
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM trade_context_answers WHERE card_id IN (${cardIds.map(() => '?').join(', ')}) ORDER BY rowid`).all(...cardIds)
  return rows.map(rowOf)
}

/** Every row as a backup holds it, in the order written. */
export function listAllContextAnswers(db: Db): TradeContextRow[] {
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM trade_context_answers ORDER BY rowid`).all()
  return rows.map(rowOf)
}

/** A row as it was, by a restore — a plain insert: the backup's pre-flight has already refused a duplicate. */
export function putBackContextAnswers(db: Db, row: TradeContextRow): void {
  db.prepare(`INSERT INTO trade_context_answers (${COLUMNS}) VALUES (${VALUES})`).run(rowOf(row))
}
