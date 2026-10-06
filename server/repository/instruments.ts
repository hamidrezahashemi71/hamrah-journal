import { InstrumentSchema, type Instrument } from '../../shared/schemas/instrument.ts'
import type { Db } from '../db/connection.ts'
import { visible } from './card-visibility.ts'

/**
 * All SQL for `instruments`. Rows are parsed on the way out for D-019's reason: that is what
 * replaces an ORM's column safety, and it matters more here than almost anywhere else — a
 * `value_per_unit_minor` that came back `undefined` because a column was renamed would not fail,
 * it would size every position by `NaN`.
 *
 * **One write, and it changes no number** (day 19). The editing dialog (`PHASE2_PLAN_CARD_SPEC.md` §15)
 * is still a separate feature with its own session; `scope-warden` ruled it out of 11b and it has not
 * been built. `confirmFromMt5` below is not that dialog: it moves `value_source` and nothing else.
 */

const COLUMNS =
  'symbol, price_scale, value_per_unit_minor, lot_step, min_lot, value_source, confirmed_login, created_at, updated_at'

/** Every instrument, alphabetically — one row today, and the order is what a picker would use. */
export function listInstruments(db: Db): Instrument[] {
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM instruments ORDER BY symbol`).all()
  return rows.map((row) => InstrumentSchema.parse(row))
}

export function getInstrument(db: Db, symbol: string): Instrument | null {
  const row: unknown = db.prepare(`SELECT ${COLUMNS} FROM instruments WHERE symbol = ?`).get(symbol)
  return row === undefined ? null : InstrumentSchema.parse(row)
}

/**
 * **How many cards a change to this row would rewrite.**
 *
 * Counted, never estimated, because it is the sentence the screen puts in front of him before anything
 * is confirmed. A card is affected when its money at risk is computed from this instrument at all — it
 * names the symbol and has the entry, stop and volume the calculation needs (`shared/risk.ts`). Deleted
 * cards are excluded: they are on no screen, and counting them would overstate the damage while looking
 * precise.
 *
 * It queries `cards` from the instruments module on purpose. The question is *this instrument's blast
 * radius*, not *these cards* — and `cards.ts` is already at its length ceiling.
 */
export function countCardsPricedBy(db: Db, symbol: string): number {
  const row = db
    .prepare(
      `SELECT COUNT(*) AS count FROM cards
        WHERE symbol = ?
          AND ${visible('live')}
          AND entry_price_scaled IS NOT NULL
          AND stop_price_scaled IS NOT NULL
          AND volume_lots_hundredths IS NOT NULL`,
    )
    .get(symbol) as { count: number }

  return row.count
}

/**
 * **Record that this row's figures were checked against MetaTrader, and which login checked them.
 * Change none of the figures.**
 *
 * The SQL names `value_source`, `confirmed_login` and `updated_at` and no other column, and that is the
 * whole guarantee — **stronger than the omit-list D-087 asks for, because there is no patch object to
 * omit anything from.** This function cannot be called with a `value_per_unit_minor`; there is no
 * parameter for one. A caller that wanted to change the figures would have to write a different
 * function, which is exactly the visible, deliberate act that should be required.
 *
 * That matters more here than almost anywhere in this codebase. **The risk figures are derived, never
 * stored (D-003)** — so editing `value_per_unit_minor` does not change what the journal records from now
 * on, it **retroactively changes the money at risk shown on every card already written**. How many that
 * is, is counted at read time by `countCardsPricedBy` and never quoted from memory: the number has
 * already moved twice this month. Whether such a change should ever happen, and how, is an open question
 * with the owner; it is not something a confirm button decides on the way past.
 *
 * **`login` is required, not optional.** `instruments` is global and a confirmation is not — it is one
 * reading from one terminal on one broker account (migration 0010). The schema holds `MT5` if and only
 * if a login is named, so a caller cannot record half of it.
 *
 * `updatedAt` is an argument: this layer has no clock (the note on `updateAccount`).
 *
 * Returns the row as it now stands, or `null` when there is no such symbol.
 */
export function confirmFromMt5(db: Db, symbol: string, login: number, updatedAt: string): Instrument | null {
  const changed = db
    .prepare(`UPDATE instruments SET value_source = 'MT5', confirmed_login = ?, updated_at = ? WHERE symbol = ?`)
    .run(login, updatedAt, symbol)

  return changed.changes === 0 ? null : getInstrument(db, symbol)
}
