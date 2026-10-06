import type { InstrumentFill } from '../../shared/schemas/instrument-fill.ts'
import { InstrumentSchema, type Instrument } from '../../shared/schemas/instrument.ts'
import type { Db } from '../db/connection.ts'
import { visible } from './card-visibility.ts'

/**
 * All SQL for `instruments`. Rows are parsed on the way out for D-019's reason: that is what
 * replaces an ORM's column safety, and it matters more here than almost anywhere else — a
 * `value_per_unit_minor` that came back `undefined` because a column was renamed would not fail,
 * it would size every position by `NaN`.
 *
 * **Two writes, and neither changes a number** (day 19, day 20). The editing dialog
 * (`PHASE2_PLAN_CARD_SPEC.md` §15) is still a separate feature with its own session; `scope-warden`
 * ruled it out of 11b and it has not been built. Neither `confirmFromMt5` nor `confirmFromFill` below
 * is that dialog: they record *what evidence vouches for* the figures, and have no parameter that could
 * move one.
 */

const COLUMNS = `symbol, price_scale, value_per_unit_minor, lot_step, min_lot, value_source, confirmed_login,
    fill_login, fill_ticket, fill_open_price_scaled, fill_close_price_scaled, fill_volume_lots_hundredths,
    fill_profit_minor, created_at, updated_at`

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
 *
 * ## It clears a fill confirmation, and that is forced rather than chosen (day 20)
 *
 * `value_source` names **one** kind of evidence, and migration 0011 holds `MANUAL` if and only if the
 * six fill columns are present. So a row cannot say "MetaTrader agrees" and carry a fill at the same
 * time: writing `MT5` without clearing them would be refused by the schema, which is the correct
 * behaviour of a CHECK and not something to work around here.
 *
 * **The consequence, said plainly: confirming from MetaTrader DISCARDS the record of a fill that had
 * confirmed the same row.** That is a real loss and it is written down rather than hidden — it is also
 * unreachable on his broker today, because `symbol_info` contradicts itself and the MT5 confirm can
 * never become permitted (D-259). If it ever does, the right answer is almost certainly to refuse the
 * overwrite — a fill is stronger evidence than a self-description — and that is the owner's call, not
 * a decision for this function to make quietly on the way past.
 */
export function confirmFromMt5(db: Db, symbol: string, login: number, updatedAt: string): Instrument | null {
  const changed = db
    .prepare(
      `UPDATE instruments
          SET value_source = 'MT5', confirmed_login = ?, updated_at = ?,
              fill_login = NULL, fill_ticket = NULL, fill_open_price_scaled = NULL,
              fill_close_price_scaled = NULL, fill_volume_lots_hundredths = NULL, fill_profit_minor = NULL
        WHERE symbol = ?`,
    )
    .run(login, updatedAt, symbol)

  return changed.changes === 0 ? null : getInstrument(db, symbol)
}

/**
 * **Record that a row's figures were proved by a REAL FILL, and store the fill. Change no figure.**
 *
 * The second of the two confirmations, and the one that works on his broker. `confirmFromMt5` above
 * records that `symbol_info` agreed; this records that the broker *paid out* what the row predicts —
 * different evidence, which is why migration 0011 gives it its own columns and its own login instead
 * of borrowing `confirmed_login` (whose CHECK forbids a login on a `MANUAL` row, deliberately).
 *
 * It carries `confirmFromMt5`'s guarantee in the same way, and for the same reason: **there is no
 * parameter here for `value_per_unit_minor` or any other figure.** The risk figures are derived, never
 * stored (D-003), so moving one would retroactively change the money at risk shown on every card
 * already written. A caller that wanted that would have to write a different function.
 *
 * The fill is not re-judged here. Whether it agrees with the row is `shared/fill-confirms-instrument.ts`'s
 * question, decided by the route against a terminal whose login it has asserted; this layer's job is to
 * write what it is given, in one statement, or not at all.
 *
 * `updatedAt` is an argument: this layer has no clock.
 */
export function confirmFromFill(db: Db, symbol: string, fill: InstrumentFill, updatedAt: string): Instrument | null {
  const changed = db
    .prepare(
      `UPDATE instruments
          SET value_source = 'MANUAL', confirmed_login = NULL, updated_at = @updated_at,
              fill_login = @login, fill_ticket = @ticket,
              fill_open_price_scaled = @open_price_scaled, fill_close_price_scaled = @close_price_scaled,
              fill_volume_lots_hundredths = @volume_lots_hundredths, fill_profit_minor = @profit_minor
        WHERE symbol = @symbol`,
    )
    .run({ ...fill, symbol, updated_at: updatedAt })

  return changed.changes === 0 ? null : getInstrument(db, symbol)
}
