import { fillConfirmationOf } from '../../shared/fill-confirms-instrument.ts'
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
 * **Every read is ONE ACCOUNT'S** (migration 0027, INSTR-1): a definition belongs to a journal account, and there is
 * no function here that returns instruments across accounts to anything but a backup. The one exception lives in its
 * own file, `server-confirmations.ts`: the fill-proved rows of one broker server, for TERM-1's reuse (D-831).
 *
 * **Two confirmations, neither changes a number, and neither destroys evidence** (day 19, day 20). The dialog
 * (`PHASE2_PLAN_CARD_SPEC.md` §15) is still a separate feature with its own session; `scope-warden`
 * ruled it out of 11b and it has not been built. Neither `confirmFromMt5` nor `confirmFromFill` below
 * is that dialog: they record *what evidence vouches for* the figures, and have no parameter that could
 * move one.
 */

/**
 * **What a confirmation did** — or why it did nothing (D-272).
 *
 * A bare `Instrument | null` cannot carry this: `null` already meant *no such symbol*, and the refusal that
 * matters now — *a fill already proves these figures* — has to reach the screen **with the fill**, so he can
 * see which execution stands in the way rather than being told no.
 */
export type ConfirmRefusal = 'unknown-instrument' | 'already-proved-by-a-fill'

export type Confirmation =
  | { readonly ok: true; readonly instrument: Instrument }
  | { readonly ok: false; readonly reason: ConfirmRefusal; readonly fill: InstrumentFill | null }

export const INSTRUMENT_COLUMNS = `account_id, symbol, price_scale, value_per_unit_minor, lot_step, min_lot, value_source, confirmed_login,
    fill_login, fill_ticket, fill_open_price_scaled, fill_close_price_scaled, fill_volume_lots_hundredths,
    fill_profit_minor, spec_server, spec_login, spec_contract_value_per_unit_minor, spec_tick_value_per_unit_minor,
    max_lot, spec_read_at, risk_per_trade_bp, day_loss_max_bp, created_at, updated_at`

/** One account's definitions, alphabetically — the order a picker uses. */
export function listInstruments(db: Db, accountId: string): Instrument[] {
  const rows: unknown[] = db.prepare(`SELECT ${INSTRUMENT_COLUMNS} FROM instruments WHERE account_id = ? ORDER BY symbol`).all(accountId)
  return rows.map((row) => InstrumentSchema.parse(row))
}

export function getInstrument(db: Db, accountId: string, symbol: string): Instrument | null {
  const row: unknown = db.prepare(`SELECT ${INSTRUMENT_COLUMNS} FROM instruments WHERE account_id = ? AND symbol = ?`).get(accountId, symbol)
  return row === undefined ? null : InstrumentSchema.parse(row)
}

const HISTORY_COLUMNS = 'id, account_id, symbol, confirmed_login, confirmed_at, replaced_at, replaced_by_fill_ticket'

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
export function countCardsPricedBy(db: Db, accountId: string, symbol: string): number {
  const row = db
    .prepare(
      `SELECT COUNT(*) AS count FROM cards
        WHERE account_id = ? AND symbol = ?
          AND ${visible('live')}
          AND entry_price_scaled IS NOT NULL
          AND stop_price_scaled IS NOT NULL
          AND volume_lots_hundredths IS NOT NULL`,
    )
    .get(accountId, symbol) as { count: number }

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
 * **`login` is required, not optional.** A confirmation is one reading from one terminal on one broker account
 * (migration 0010), and on a row carried over by 0027 that may be another account's. The schema holds `MT5` if and only
 * if a login is named, so a caller cannot record half of it.
 *
 * `updatedAt` is an argument: this layer has no clock (the note on `updateAccount`).
 *
 * ## It REFUSES while a fill is stored, and no longer discards one (owner's ruling, 2026-10-06; D-272)
 *
 * Until that ruling this function cleared the six fill columns on its way past, because `value_source`
 * names one kind of evidence and the schema holds `MANUAL` if and only if a fill is present — so writing
 * `MT5` over a fill-confirmed row meant discarding the fill. That was recorded as a known loss and is now
 * simply **not allowed**: a fill is the broker having paid out, a specification reading is the broker
 * describing itself, and the stronger evidence does not give way to the weaker because a button was
 * pressed. `refuseIfProvedByAFill` below has the whole reasoning.
 *
 * It is still unreachable on his broker (D-259), and that is *why* it had to be decided rather than left:
 * a rule nobody can currently trip is a rule nobody will notice is wrong.
 */
export function confirmFromMt5(db: Db, accountId: string, symbol: string, login: number, updatedAt: string): Confirmation {
  const refusal = refuseIfProvedByAFill(db, accountId, symbol)
  if (refusal !== null) return refusal

  const changed = db
    .prepare(
      `UPDATE instruments
          SET value_source = 'MT5', confirmed_login = ?, updated_at = ?
        WHERE account_id = ? AND symbol = ? AND value_source <> 'MANUAL'`,
    )
    .run(login, updatedAt, accountId, symbol)

  return written(db, accountId, symbol, changed.changes)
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
 * **A second fill is REFUSED rather than written over the first** (owner's ruling, 2026-10-06; D-272) —
 * including an identical resubmission, which is not worth telling apart: the screen already shows the
 * stored fill, so a press that changes nothing should say so rather than quietly rewrite `updated_at`.
 *
 * `updatedAt` is an argument: this layer has no clock.
 */
export function confirmFromFill(db: Db, accountId: string, symbol: string, fill: InstrumentFill, updatedAt: string): Confirmation {
  const refusal = refuseIfProvedByAFill(db, accountId, symbol)
  if (refusal !== null) return refusal
  return db.transaction(() => {
    // Read before the fill clears it; kept only once the fill has landed (`data-integrity-reviewer`, 23B-5).
    const replaced = getInstrument(db, accountId, symbol)
    const outcome = writeFill(db, accountId, symbol, fill, updatedAt)
    if (outcome.ok) keepReplacedConfirmation(db, replaced, fill.ticket, updatedAt)
    return outcome
  })()
}

/**
 * **A MetaTrader confirmation a fill replaces is KEPT** (D-307, owner's ruling; written from day 23B-5, D-359). The fill
 * clears `confirmed_login`, so the row alone stops saying which terminal's `symbol_info` had agreed; the history says it
 * — the login, when it agreed (the row's `updated_at` from that confirmation), when it was replaced and by which fill.
 * In the fill's own transaction: a history row with no fill behind it, or a fill that erased one, is never left. A row
 * with no MetaTrader confirmation has nothing to keep. The id is minted here: it names nothing anyone refers to.
 */
function keepReplacedConfirmation(db: Db, existing: Instrument | null, ticket: string, replacedAt: string): void {
  if (existing === null || existing.confirmed_login === null) return
  db.prepare(
    `INSERT INTO instrument_confirmation_history (${HISTORY_COLUMNS})
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(crypto.randomUUID(), existing.account_id, existing.symbol, existing.confirmed_login, existing.updated_at, replacedAt, ticket)
}

function writeFill(db: Db, accountId: string, symbol: string, fill: InstrumentFill, updatedAt: string): Confirmation {
  const changed = db
    .prepare(
      `UPDATE instruments
          SET value_source = 'MANUAL', confirmed_login = NULL, updated_at = @updated_at,
              fill_login = @login, fill_ticket = @ticket,
              fill_open_price_scaled = @open_price_scaled, fill_close_price_scaled = @close_price_scaled,
              fill_volume_lots_hundredths = @volume_lots_hundredths, fill_profit_minor = @profit_minor
        WHERE account_id = @account_id AND symbol = @symbol AND value_source <> 'MANUAL'`,
    )
    .run({ ...fill, account_id: accountId, symbol, updated_at: updatedAt })

  return written(db, accountId, symbol, changed.changes)
}

/**
 * **Stored evidence is never replaced silently** (owner's ruling, 2026-10-06; D-272).
 *
 * Both confirmations refuse outright while a fill is stored on the row — a second fill does not take the
 * place of the first, and a MetaTrader confirmation does not discard one. The earlier reading of this was
 * that `value_source` names one kind of evidence so the newest write wins; the owner's ruling is the
 * opposite, and it is the better rule: **a record whose job is to be believed by a later reader must not be
 * able to vanish as a side effect of pressing a button.**
 *
 * It is enforced twice on purpose, and the two are not the same check written out:
 *
 *   * **this function** reads the row and returns the refusal *with the stored fill*, because the screen has
 *     to be able to say which execution already vouches for the figures — a refusal he cannot act on is a
 *     dead end with a polite tone (`FARSI_COPY_REVIEW.md` §22's rule);
 *   * **`AND value_source <> 'MANUAL'`** in both UPDATEs, so the guarantee survives a caller that forgets to
 *     ask. That clause is what makes this a property of the SQL rather than of a branch above it.
 *
 * **`confirmFromMt5` no longer nulls the six fill columns**, which it had to do while it was allowed to
 * overwrite a fill. Now that it cannot, the nulling would only be reachable if this guard were bypassed —
 * and in that case the right outcome is migration 0011's CHECK throwing, loudly, rather than this function
 * tidying away the evidence on the way to a successful write.
 */
function refuseIfProvedByAFill(db: Db, accountId: string, symbol: string): Confirmation | null {
  const existing = getInstrument(db, accountId, symbol)
  if (existing === null) return { ok: false, reason: 'unknown-instrument', fill: null }

  const fill = fillConfirmationOf(existing)
  return fill === null ? null : { ok: false, reason: 'already-proved-by-a-fill', fill }
}

/** The row as it now stands — or, if the UPDATE matched nothing after the guard passed, the guard again. */
function written(db: Db, accountId: string, symbol: string, changes: number): Confirmation {
  if (changes === 0) return refuseIfProvedByAFill(db, accountId, symbol) ?? { ok: false, reason: 'unknown-instrument', fill: null }

  const instrument = getInstrument(db, accountId, symbol)
  if (instrument === null) throw new Error(`wrote ${symbol} and could not read it back`)
  return { ok: true, instrument }
}
