import { BreakoutFiguresSchema, BreakoutSnapshotSchema, type BreakoutFigures, type BreakoutSnapshot } from '../../shared/schemas/breakout.ts'
import type { Db } from '../db/connection.ts'
import { visible } from './card-visibility.ts'

/**
 * **A #plan's or #trade's breakout snapshot** (migration 0054, BRK-1, D-867…D-872).
 *
 * - **Written once, filled once.** A pending row goes in with its card (`addPendingBreakout`, a second one writes
 *   nothing); the pass fills it (`fillBreakout`, only while `brk_computed_at` is NULL — a second fill changes nothing).
 *   Nothing here updates a filled row or deletes one: the card's and the account's deletes take them by cascade, and a
 *   card's delete is a mark that leaves them for its restore. `server/breakouts/frozen.test.ts` holds that no other file
 *   in `server/` writes to the table but to put back a restore's rows.
 * - **Stamped once** (BRK-2, D-878): its four outcome columns are written by `stampBreakoutOutcome` alone, only on a
 *   filled row and only while `brk_outcome` is NULL — a second stamp changes nothing; nothing else here touches them.
 * - Every row passes its schema both ways.
 */
const COLUMNS = [
  'card_id', 'account_id', 'as_of', 'price_scale', 'auto_analysis_card_id', 'brk_level_scaled', 'brk_level_source', 'brk_touch_count',
  'brk_compression_bp', 'brk_overlap_bp', 'brk_approach', 'brk_bar_body_bp', 'brk_bar_size_bp', 'brk_room_r_hundredths', 'brk_session',
  'brk_news_minutes', 'brk_atr_scaled', 'brk_computed_at', 'brk_outcome', 'brk_outcome_at', 'brk_mfe_r_hundredths', 'brk_atr_at_stamp_scaled',
].join(', ')
const VALUES = COLUMNS.split(', ').map((column) => `@${column}`).join(', ')
const FIGURES = Object.keys(BreakoutFiguresSchema.shape)

const rowOf = (row: unknown): BreakoutSnapshot => BreakoutSnapshotSchema.parse(row)

export interface PendingBreakout {
  readonly card_id: string
  readonly account_id: string
  readonly as_of: string
  readonly auto_analysis_card_id: string | null
}

/** The row a new card is written with: its moment and the link the journal made. True when it was new. */
export function addPendingBreakout(db: Db, pending: PendingBreakout): boolean {
  const row = BreakoutSnapshotSchema.parse({
    ...pending, price_scale: null, ...Object.fromEntries(FIGURES.map((figure) => [figure, null])), brk_computed_at: null,
    brk_outcome: null, brk_outcome_at: null, brk_mfe_r_hundredths: null, brk_atr_at_stamp_scaled: null,
  })
  return db.prepare(`INSERT INTO breakout_snapshots (${COLUMNS}) VALUES (${VALUES}) ON CONFLICT (card_id) DO NOTHING`).run(row).changes === 1
}

/**
 * **The one fill** — the figures, the scale they were read at, when, and the moment they describe when it was learnt only
 * now (a typed #trade's MetaTrader stamp, D-875). False when it was already filled.
 */
export function fillBreakout(db: Db, cardId: string, figures: BreakoutFigures, priceScale: number | null, computedAt: string, asOf?: string): boolean {
  const current = db.prepare(`SELECT ${COLUMNS} FROM breakout_snapshots WHERE card_id = ?`).get(cardId)
  if (current === undefined) return false
  const pending = rowOf(current)
  const row = BreakoutSnapshotSchema.parse({ ...pending, ...BreakoutFiguresSchema.parse(figures), price_scale: priceScale, brk_computed_at: computedAt, as_of: asOf ?? pending.as_of })
  const sets = [...FIGURES, 'price_scale', 'brk_computed_at', 'as_of'].map((column) => `${column} = @${column}`).join(', ')
  return db.prepare(`UPDATE breakout_snapshots SET ${sets} WHERE card_id = @card_id AND brk_computed_at IS NULL`).run(row).changes === 1
}

/** BRK-2's stamp: what the market did after the save, when it was decided, the hypothetical best move, ATR then. */
export type BreakoutOutcomeFigures = Pick<BreakoutSnapshot, 'brk_outcome' | 'brk_outcome_at' | 'brk_mfe_r_hundredths' | 'brk_atr_at_stamp_scaled'>

/**
 * **The one stamp** (BRK-2, D-878). False when the row was stamped already, is still pending, or is not there. Its four
 * columns are written out in the statement, so `frozen.test.ts` reads exactly what it may touch (the reviewer's m3).
 */
export function stampBreakoutOutcome(db: Db, cardId: string, stamp: BreakoutOutcomeFigures): boolean {
  const current = db.prepare(`SELECT ${COLUMNS} FROM breakout_snapshots WHERE card_id = ?`).get(cardId)
  if (current === undefined) return false
  const before = rowOf(current)
  if (before.brk_computed_at === null || before.brk_outcome !== null) return false
  const row = BreakoutSnapshotSchema.parse({ ...before, ...stamp })
  return db.prepare(`UPDATE breakout_snapshots SET brk_outcome = @brk_outcome, brk_outcome_at = @brk_outcome_at, brk_mfe_r_hundredths = @brk_mfe_r_hundredths, brk_atr_at_stamp_scaled = @brk_atr_at_stamp_scaled WHERE card_id = @card_id AND brk_outcome IS NULL AND brk_computed_at IS NOT NULL`).run(row).changes === 1
}

/**
 * The filled, priced rows of live cards not stamped yet, oldest moment first — what BRK-2's pass may owe, whatever became
 * of the plan (withdrawn, swept, missed, taken). Which kinds are stamped is the pass's, from the registry.
 */
export function listUnstampedBreakouts(db: Db): BreakoutSnapshot[] {
  const rows: unknown[] = db.prepare(
    `SELECT ${COLUMNS.split(', ').map((column) => `b.${column}`).join(', ')} FROM breakout_snapshots b JOIN cards ON cards.id = b.card_id
      WHERE b.brk_computed_at IS NOT NULL AND b.brk_outcome IS NULL AND b.price_scale IS NOT NULL AND b.brk_level_scaled IS NOT NULL
        AND ${visible('live', 'cards')} ORDER BY unixepoch(b.as_of), b.rowid`,
  ).all()
  return rows.map(rowOf)
}

/** The pending rows of live cards, oldest moment first — what the pass owes. A card in the bin waits for its restore. */
export function listPendingBreakouts(db: Db): BreakoutSnapshot[] {
  const rows: unknown[] = db.prepare(
    `SELECT ${COLUMNS.split(', ').map((column) => `b.${column}`).join(', ')} FROM breakout_snapshots b JOIN cards ON cards.id = b.card_id
      WHERE b.brk_computed_at IS NULL AND ${visible('live', 'cards')} ORDER BY unixepoch(b.as_of), b.rowid`,
  ).all()
  return rows.map(rowOf)
}

/** The snapshots of the given cards — what the day read draws. */
export function breakoutsOfCards(db: Db, cardIds: readonly string[]): BreakoutSnapshot[] {
  if (cardIds.length === 0) return []
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM breakout_snapshots WHERE card_id IN (${cardIds.map(() => '?').join(', ')}) ORDER BY rowid`).all(...cardIds)
  return rows.map(rowOf)
}

/** Every snapshot as a backup holds it, in the order written. */
export function listAllBreakoutSnapshots(db: Db): BreakoutSnapshot[] {
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM breakout_snapshots ORDER BY rowid`).all()
  return rows.map(rowOf)
}

/** A row as it was, by a restore — a plain insert: the backup's pre-flight has already refused a duplicate. */
export function putBackBreakoutSnapshot(db: Db, snapshot: BreakoutSnapshot): void {
  db.prepare(`INSERT INTO breakout_snapshots (${COLUMNS}) VALUES (${VALUES})`).run(BreakoutSnapshotSchema.parse(snapshot))
}
