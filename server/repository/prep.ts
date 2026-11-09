import { PrepLevelRowSchema, PrepRunRowSchema, type PrepLevelRow, type PrepRunRow } from '../../shared/schemas/prep.ts'
import type { Db } from '../db/connection.ts'

/**
 * **The 09:30 prep, as imported** (migration 0061, PREP-1, D-938, D-940) — the indicator's file, kept once and frozen.
 *
 * The import inserts a run and its levels and nothing else touches them, but for two writes: the card made from it,
 * linked in the same transaction (`linkPrepCard`), and his press of «تأیید پرپ» (`confirmPrepRun`) — each once, each
 * refusing a second. The account's delete takes both tables by cascade; nothing here deletes.
 */
const RUN_COLUMNS = 'id, account_id, broker_day, symbol, label, ratio_bp, move_atr_hundredths, atr5_scaled, atr1_scaled, m5_bars, computed_at_broker, imported_at, source, card_id, confirmed_at'
const LEVEL_COLUMNS = 'run_id, kind, price_scaled, touches_48h'
const valuesOf = (columns: string): string => columns.split(', ').map((column) => `@${column}`).join(', ')

const runOf = (row: unknown): PrepRunRow => PrepRunRowSchema.parse(row)
const levelOf = (row: unknown): PrepLevelRow => PrepLevelRowSchema.parse(row)

/**
 * The run and its levels, unless the day already has one for this symbol — then nothing, and false: the first file
 * wins (D-940). Call inside the caller's transaction, so the levels and the card go in with the run or not at all.
 */
export function addPrepRun(db: Db, run: PrepRunRow, levels: readonly PrepLevelRow[]): boolean {
  const row = PrepRunRowSchema.parse(run)
  const added = db.prepare(`INSERT INTO prep_runs (${RUN_COLUMNS}) VALUES (${valuesOf(RUN_COLUMNS)}) ON CONFLICT (account_id, broker_day, symbol) DO NOTHING`).run(row).changes === 1
  if (!added) return false
  const insert = db.prepare(`INSERT INTO prep_levels (${LEVEL_COLUMNS}) VALUES (${valuesOf(LEVEL_COLUMNS)})`)
  for (const level of levels) {
    if (level.run_id !== row.id) throw new Error('a prep level belongs to the run it is added with')
    insert.run(PrepLevelRowSchema.parse(level))
  }
  return true
}

/** The card made from a run — once: a run already linked is never relinked. True when it was linked now. */
export function linkPrepCard(db: Db, runId: string, cardId: string): boolean {
  return db.prepare('UPDATE prep_runs SET card_id = ? WHERE id = ? AND card_id IS NULL').run(cardId, runId).changes === 1
}

/** His «تأیید پرپ» — once: a second press changes nothing and says so (false). */
export function confirmPrepRun(db: Db, runId: string, at: string): boolean {
  return db.prepare('UPDATE prep_runs SET confirmed_at = ? WHERE id = ? AND confirmed_at IS NULL').run(at, runId).changes === 1
}

export function getPrepRun(db: Db, runId: string): PrepRunRow | null {
  const row: unknown = db.prepare(`SELECT ${RUN_COLUMNS} FROM prep_runs WHERE id = ?`).get(runId)
  return row === undefined ? null : runOf(row)
}

/** The account's run for a broker day and symbol, if the indicator's file was read. */
export function findPrepRun(db: Db, accountId: string, brokerDay: string, symbol: string): PrepRunRow | null {
  const row: unknown = db.prepare(`SELECT ${RUN_COLUMNS} FROM prep_runs WHERE account_id = ? AND broker_day = ? AND symbol = ?`).get(accountId, brokerDay, symbol)
  return row === undefined ? null : runOf(row)
}

/** The account's runs of a broker day — one per symbol it had a chart with the indicator on. */
export function listPrepRunsOfDay(db: Db, accountId: string, brokerDay: string): PrepRunRow[] {
  const rows: unknown[] = db.prepare(`SELECT ${RUN_COLUMNS} FROM prep_runs WHERE account_id = ? AND broker_day = ? ORDER BY symbol`).all(accountId, brokerDay)
  return rows.map(runOf)
}

/** The runs whose card is one of these — the day read's one query for the prep cards on screen. */
export function prepRunsOfCards(db: Db, cardIds: readonly string[]): PrepRunRow[] {
  if (cardIds.length === 0) return []
  const rows: unknown[] = db.prepare(`SELECT ${RUN_COLUMNS} FROM prep_runs WHERE card_id IN (${cardIds.map(() => '?').join(', ')}) ORDER BY rowid`).all(...cardIds)
  return rows.map(runOf)
}

/** A run's levels, highest price first — the ladder the card and the chart draw. */
export function listPrepLevels(db: Db, runId: string): PrepLevelRow[] {
  const rows: unknown[] = db.prepare(`SELECT ${LEVEL_COLUMNS} FROM prep_levels WHERE run_id = ? ORDER BY price_scaled DESC, kind`).all(runId)
  return rows.map(levelOf)
}

/** Every run and every level as a backup holds them, in the order written. */
export function listAllPrepRuns(db: Db): PrepRunRow[] {
  const rows: unknown[] = db.prepare(`SELECT ${RUN_COLUMNS} FROM prep_runs ORDER BY rowid`).all()
  return rows.map(runOf)
}

export function listAllPrepLevels(db: Db): PrepLevelRow[] {
  const rows: unknown[] = db.prepare(`SELECT ${LEVEL_COLUMNS} FROM prep_levels ORDER BY rowid`).all()
  return rows.map(levelOf)
}

/** A row as it was, by a restore — a plain insert: the backup's pre-flight has already refused a duplicate. */
export function putBackPrepRun(db: Db, run: PrepRunRow): void {
  db.prepare(`INSERT INTO prep_runs (${RUN_COLUMNS}) VALUES (${valuesOf(RUN_COLUMNS)})`).run(PrepRunRowSchema.parse(run))
}

export function putBackPrepLevel(db: Db, level: PrepLevelRow): void {
  db.prepare(`INSERT INTO prep_levels (${LEVEL_COLUMNS}) VALUES (${valuesOf(LEVEL_COLUMNS)})`).run(PrepLevelRowSchema.parse(level))
}
