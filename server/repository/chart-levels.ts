import { ChartLevelRowSchema, type ChartLevelRow } from '../../shared/schemas/chart-level.ts'
import type { Db } from '../db/connection.ts'

/**
 * **His chart levels — the SQL, and nothing else** (CHART-1, migration 0089, D-1127, D-1129). The levels are written by the
 * explicit operations of the plan's §2.1 (`server/domain/chart-levels/set.ts` judges them; `server/plan-lines/levels-write.ts`
 * runs them in one transaction): a new row inserted, a row's kind, keep and removal updated — never a whole set. What the
 * backup and the files read is here too. A row is never deleted alone: only with its account (CASCADE).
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

/**
 * **The levels one symbol's file carries on its account's day** (D-1128): that day's, and his kept ones of any day — a kept
 * level written under a later day by a re-measured clock is still drawn (data-integrity-reviewer's note 5) — never a
 * removed one; in his order, the id breaking a tie.
 */
export function listLevelsOnFile(db: Db, accountId: string, symbol: string, day: string): ChartLevelRow[] {
  const rows: unknown[] = db
    .prepare(`SELECT ${LIST} FROM chart_levels WHERE account_id = ? AND symbol = ? AND removed_at IS NULL AND (day = ? OR kept = 1) ORDER BY position, id`)
    .all(accountId, symbol, day)
  return rows.map(rowOf)
}

/** The rows these ids name — by id alone, whatever their account or symbol (the key is global; the write judges whose). */
export function chartLevelsByIds(db: Db, ids: readonly string[]): ChartLevelRow[] {
  if (ids.length === 0) return []
  const rows: unknown[] = db.prepare(`SELECT ${LIST} FROM chart_levels WHERE id IN (SELECT value FROM json_each(?)) ORDER BY id`).all(JSON.stringify(ids))
  return rows.map(rowOf)
}

/** The position a new level of this symbol takes: after every row of it, removed ones too — his order never reshuffles. */
export function nextLevelPosition(db: Db, accountId: string, symbol: string): number {
  const row = db.prepare('SELECT COALESCE(MAX(position) + 1, 0) AS next FROM chart_levels WHERE account_id = ? AND symbol = ?').get(accountId, symbol) as { next: number }
  return row.next
}

const insert = (db: Db, row: ChartLevelRow): void => {
  db.prepare(`INSERT INTO chart_levels (${LIST}) VALUES (${COLUMNS.map((column) => `@${column}`).join(', ')})`).run(rowOf(row))
}

/** A level he drew, as the write judged it. */
export function insertChartLevel(db: Db, row: ChartLevelRow): void {
  insert(db, row)
}

/**
 * A level's kind, keep and removal, as the write judged them — scoped to its account and symbol. **Throws when it is not
 * exactly that one row**, so the write's transaction rolls back whole (the plan's §2.1: one miss refuses everything).
 */
export function updateChartLevel(db: Db, row: ChartLevelRow): void {
  const checked = rowOf(row)
  const changed = db
    .prepare('UPDATE chart_levels SET kind = @kind, kept = @kept, updated_at = @updated_at, removed_at = @removed_at WHERE id = @id AND account_id = @account_id AND symbol = @symbol')
    .run({ id: checked.id, account_id: checked.account_id, symbol: checked.symbol, kind: checked.kind, kept: checked.kept, updated_at: checked.updated_at, removed_at: checked.removed_at }).changes
  if (changed !== 1) throw new Error(`chart level ${checked.id} is not one row of ${checked.symbol} on its account`)
}

/** A row as it was, by a restore — a plain insert after its account, its instrument and its card: the pre-flight judged it. */
export function putBackChartLevel(db: Db, row: ChartLevelRow): void {
  insert(db, row)
}
