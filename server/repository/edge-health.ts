import { EdgeHealthSchema, type EdgeHealth } from '../../shared/schemas/edge-health.ts'
import type { Db } from '../db/connection.ts'

/**
 * **The weekly runs of the declared candidate** (migration 0056, SIG-C, D-886).
 *
 * - **Insert-only.** One insert, and nothing here updates or deletes a row; the account's delete takes them by cascade.
 *   `server/signals/shadow-only.test.ts` holds that no file in `server/` writes UPDATE or DELETE against the table.
 * - **One a week** (account, symbol, period_to): a second look, or a Monday catch-up of the same week, writes nothing
 *   and says so.
 * - Every row passes its schema both ways; `by_hour` is JSON in the table and a list in the code.
 */
const COLUMNS = 'id, account_id, symbol, period_from, period_to, days, trend_days, trades, sum_r_hundredths, net_minor, start_balance_minor, max_dd_bp, max_dd_minor, by_hour, price_scale, computed_at'
const VALUES = COLUMNS.split(', ').map((column) => `@${column}`).join(', ')

const rowOf = (row: unknown): EdgeHealth => {
  const raw = row as Record<string, unknown>
  return EdgeHealthSchema.parse({ ...raw, by_hour: JSON.parse(String(raw.by_hour)) as unknown })
}
const valuesOf = (edge: EdgeHealth): Record<string, unknown> => {
  const row = EdgeHealthSchema.parse(edge)
  return { ...row, by_hour: JSON.stringify(row.by_hour) }
}

/** A week's run, kept unless that week's window is already held. True when it was new. */
export function addEdgeHealth(db: Db, edge: EdgeHealth): boolean {
  return db.prepare(`INSERT INTO edge_health (${COLUMNS}) VALUES (${VALUES}) ON CONFLICT (account_id, symbol, period_to) DO NOTHING`).run(valuesOf(edge)).changes === 1
}

/** The newest run of an account's series, or null before the first. */
export function latestEdgeHealth(db: Db, accountId: string, symbol: string): EdgeHealth | null {
  const row: unknown = db.prepare(`SELECT ${COLUMNS} FROM edge_health WHERE account_id = ? AND symbol = ? ORDER BY period_to DESC LIMIT 1`).get(accountId, symbol)
  return row === undefined ? null : rowOf(row)
}

/** Whether a run of the series ends inside `[from, to]` — the week that Saturday starts is then written. */
export function edgeHealthEndsWithin(db: Db, accountId: string, symbol: string, from: string, to: string): boolean {
  return db.prepare('SELECT 1 FROM edge_health WHERE account_id = ? AND symbol = ? AND period_to BETWEEN ? AND ? LIMIT 1').get(accountId, symbol, from, to) !== undefined
}

/** Every run as a backup holds it, in the order written. */
export function listAllEdgeHealth(db: Db): EdgeHealth[] {
  return db.prepare(`SELECT ${COLUMNS} FROM edge_health ORDER BY rowid`).all().map(rowOf)
}

/** A row as it was, by a restore — a plain insert: the backup's pre-flight has already refused a duplicate. */
export function putBackEdgeHealth(db: Db, edge: EdgeHealth): void {
  db.prepare(`INSERT INTO edge_health (${COLUMNS}) VALUES (${VALUES})`).run(valuesOf(edge))
}
