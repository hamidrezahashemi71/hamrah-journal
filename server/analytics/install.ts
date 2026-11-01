import fs from 'node:fs'

import { CARD_KIND_LIST } from '../../shared/card-kinds/index.ts'
import type { Db } from '../db/connection.ts'
import { isPlan, isTrade } from '../domain/day-review/input.ts'

const VIEWS_SQL = new URL('./views.sql', import.meta.url)

/** The views, in the order their CSVs are written: ANALYTICS-1's four, and SIG-A's shadow signals (D-860). */
export const VIEW_NAMES = ['v_trades_enriched', 'v_plans_enriched', 'v_days', 'v_breakouts', 'v_signals'] as const
export type ViewName = (typeof VIEW_NAMES)[number]

/** The kind ids a predicate admits, as an SQL list. Ids are the registry's own upper-case words, checked so. */
function kindList(admits: (card: { kind: (typeof CARD_KIND_LIST)[number]['id'] }) => boolean): string {
  const ids = CARD_KIND_LIST.map((kind) => kind.id).filter((id) => admits({ kind: id }))
  if (ids.length === 0 || ids.some((id) => !/^[A-Z_]+$/.test(id))) throw new Error(`not a list of kind ids: ${ids.join(', ')}`)
  return ids.map((id) => `'${id}'`).join(', ')
}

/**
 * **Who played a row** (SIM-4, D-882): the simulator's mechanical player — its twin account is marked in `sim_players`
 * (0055) — or him. One definition, over the `accounts a` every view joins; last in every view (C6).
 */
const ACTOR_SQL = "CASE WHEN EXISTS (SELECT 1 FROM sim_players sp WHERE sp.account_id = a.id) THEN 'MECHANICAL' ELSE 'OWNER' END"

/** `views.sql` with its kind lists and its actor filled in — what a reader runs. */
export function analyticsViewsSql(): string {
  const sql = fs.readFileSync(VIEWS_SQL, 'utf8').replaceAll('{{TRADE_KINDS}}', kindList(isTrade)).replaceAll('{{PLAN_KINDS}}', kindList(isPlan))
    .replaceAll('{{ACTOR}}', ACTOR_SQL)
  if (sql.includes('{{')) throw new Error('views.sql holds a placeholder install.ts does not fill')
  return sql
}

/**
 * **Create the analytics views on this connection** (D-792) — `TEMP`, so they exist only for as long as the connection
 * does and nothing is written into the journal's file. Works on a `readonly` connection: SQLite keeps temp objects
 * apart from the main database. Running it twice replaces them, so a reader may call it whenever it opens.
 */
export function installAnalyticsViews(db: Db): void {
  db.exec(analyticsViewsSql())
}

/** The columns a view emits, in its order — what `pragma table_info` says, so the dictionary test reads SQLite itself. */
export function viewColumns(db: Db, view: ViewName): string[] {
  return db.prepare<[], { name: string }>(`SELECT name FROM pragma_table_info('${view}', 'temp')`).all().map((column) => column.name)
}
