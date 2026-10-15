import { LevelMoveSchema, type LevelMove } from '../../shared/schemas/level-move.ts'
import type { Db } from '../db/connection.ts'

/**
 * **Every stop and target move of a position** (migration 0034, STOP-HIST-1, D-571).
 *
 * - **Append-only.** Nothing here updates or deletes a row; the account's delete takes them by cascade. Its
 *   confirmation does not count them: they are readings of the broker, as its clock and alerts are (D-351, D-390, D-571).
 * - **Stored once**: a row the table already holds — same position, stamp, level (SL or TP) and price — is ignored, so the live
 *   tick's read and the owner's backfill can both read the same line (`uq_level_move`).
 * - **Ids and instants arrive as arguments**, and every row passes its schema both ways.
 */
const COLUMNS = 'id, account_id, position_ticket, broker_time, level, price_scale, to_scaled, source, recorded_at'
const IN_ORDER = 'ORDER BY broker_time, rowid'

const rowOf = (row: unknown): LevelMove => LevelMoveSchema.parse(row)

/** The moves not yet held. Returns how many were new. */
export function recordLevelMoves(db: Db, moves: readonly LevelMove[]): number {
  // `ON CONFLICT … DO NOTHING` on the dedupe key, never `INSERT OR IGNORE`: OR IGNORE also skips a row a CHECK refuses,
  // and a refusal must never be silent (`data-integrity-reviewer`, STOP-HIST-1). Only a repeat of the move is skipped.
  const insert = db.prepare(`INSERT INTO position_level_moves (${COLUMNS})
    VALUES (@id, @account_id, @position_ticket, @broker_time, @level, @price_scale, @to_scaled, @source, @recorded_at)
    ON CONFLICT (account_id, position_ticket, broker_time, level, IFNULL(to_scaled, -1)) DO NOTHING`)
  let added = 0
  db.transaction(() => {
    for (const move of moves) added += insert.run(LevelMoveSchema.parse(move)).changes
  })()
  return added
}

/** The moves of these positions, in time order — what a day's #trade cards show. */
export function listLevelMoves(db: Db, accountId: string, tickets: readonly string[]): LevelMove[] {
  if (tickets.length === 0) return []
  const rows: unknown[] = db
    .prepare(`SELECT ${COLUMNS} FROM position_level_moves WHERE account_id = ? AND position_ticket IN (SELECT value FROM json_each(?)) ${IN_ORDER}`)
    .all(accountId, JSON.stringify(tickets))
  return rows.map(rowOf)
}

/** Every row as a backup holds it, in the order they were written — one order for one journal. */
export function listAllLevelMoves(db: Db): LevelMove[] {
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM position_level_moves ORDER BY rowid`).all()
  return rows.map(rowOf)
}

/** A row as it was, by a restore. */
export function putBackLevelMove(db: Db, move: LevelMove): void {
  db.prepare(`INSERT INTO position_level_moves (${COLUMNS})
    VALUES (@id, @account_id, @position_ticket, @broker_time, @level, @price_scale, @to_scaled, @source, @recorded_at)`).run(LevelMoveSchema.parse(move))
}
