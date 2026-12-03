import { ChartLevelRowSchema, type ChartLevelRow } from '../../shared/schemas/chart-level.ts'
import type { Db } from '../db/connection.ts'

/**
 * **His chart levels — the SQL, and nothing else** (CHART-1, migration 0089, D-1127). The levels are written by the
 * explicit operations of the plan's §2.1 (session 2: add, change, remove, revive — never a whole set); here, today, only
 * what the backup and the files read. A row is never deleted alone: only with its account (CASCADE).
 */

const COLUMNS = [
  'id', 'account_id', 'symbol', 'day', 'price_scaled', 'upper_scaled', 'price_scale', 'label', 'kind', 'kept', 'source_card_id',
  'position', 'created_at', 'updated_at', 'removed_at',
] as const
const LIST = COLUMNS.join(', ')
const rowOf = (row: unknown): ChartLevelRow => ChartLevelRowSchema.parse(row)

/** Every row as a backup holds it, removed ones too — ordered by id, so two backups of one journal are byte-equal. */
export function listAllChartLevels(db: Db): ChartLevelRow[] {
  const rows: unknown[] = db.prepare(`SELECT ${LIST} FROM chart_levels ORDER BY id`).all()
  return rows.map(rowOf)
}

/** A row as it was, by a restore — a plain insert after its account, its instrument and its card: the pre-flight judged it. */
export function putBackChartLevel(db: Db, row: ChartLevelRow): void {
  db.prepare(`INSERT INTO chart_levels (${LIST}) VALUES (${COLUMNS.map((column) => `@${column}`).join(', ')})`).run(rowOf(row))
}
