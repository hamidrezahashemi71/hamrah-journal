import { MechanicalPlaySchema, type MechanicalPlay } from '../../shared/schemas/sim-player.ts'
import type { Db } from '../db/connection.ts'

/**
 * **Every SP2L hit the mechanical player decided** (migration 0055, SIM-4, D-882).
 *
 * - **Insert-only.** One insert, never an update or a delete — `server/sim/player/player-only.test.ts` holds that no
 *   file in `server/` rewrites a row; the twin's delete takes them by cascade.
 * - **Once per hit** (account, signal_time, side): a hit decided is never decided again — the pass meets each hit on
 *   every look, and switching the player back on never back-fills one it met while off.
 */
const COLUMNS = 'id, account_id, symbol, signal_time, key_time, broker_day, side, context, price_scale, e1_scaled, sl_scaled, tp_scaled, atr_scaled, decision, reason, lots_hundredths, risk_minor, order_ticket, plan_card_id, decided_at'
const VALUES = COLUMNS.split(', ').map((column) => `@${column}`).join(', ')

const rowOf = (row: unknown): MechanicalPlay => MechanicalPlaySchema.parse(row)

/** A hit's decision, kept unless the twin already holds one for it. True when it was new. */
export function addMechanicalPlay(db: Db, play: MechanicalPlay): boolean {
  return db.prepare(`INSERT INTO mechanical_plays (${COLUMNS}) VALUES (${VALUES}) ON CONFLICT (account_id, signal_time, side) DO NOTHING`).run(MechanicalPlaySchema.parse(play)).changes === 1
}

/** The hits a twin has decided on a broker day, in the order they became known. */
export function listPlaysOfDay(db: Db, accountId: string, brokerDay: string): MechanicalPlay[] {
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM mechanical_plays WHERE account_id = ? AND broker_day = ? ORDER BY key_time, signal_time, side`).all(accountId, brokerDay)
  return rows.map(rowOf)
}

/** The order tickets a twin placed — the numbers of its plays' `ORDER:` tickets: what of the player's book is its own. */
export function listOrderTicketsOf(db: Db, accountId: string): Set<number> {
  const rows = db.prepare('SELECT order_ticket FROM mechanical_plays WHERE account_id = ? AND order_ticket IS NOT NULL').all(accountId) as { order_ticket: string }[]
  return new Set(rows.map((row) => Number(row.order_ticket.slice('ORDER:'.length))))
}

/** Every play as a backup holds it, in the order written. */
export function listAllMechanicalPlays(db: Db): MechanicalPlay[] {
  return db.prepare(`SELECT ${COLUMNS} FROM mechanical_plays ORDER BY rowid`).all().map(rowOf)
}

/** A row as it was, by a restore — a plain insert: the backup's pre-flight has already refused a duplicate. */
export function putBackMechanicalPlay(db: Db, play: MechanicalPlay): void {
  db.prepare(`INSERT INTO mechanical_plays (${COLUMNS}) VALUES (${VALUES})`).run(MechanicalPlaySchema.parse(play))
}
