import { ConfirmationHistorySchema, type ConfirmationHistory } from '../../shared/schemas/instrument-history.ts'
import { InstrumentSchema, type Instrument } from '../../shared/schemas/instrument.ts'
import type { Db } from '../db/connection.ts'
import { INSTRUMENT_COLUMNS } from './instruments.ts'

/**
 * **Every account's definitions at once — for a backup and its restore, and nothing else** (D-261's gate, taken with
 * migration 0027: the day a definition could be written at runtime, it had to be in the backup).
 *
 * Apart from `instruments.ts` on purpose. Every read there is one account's, which is what keeps a card from being
 * priced by another broker's scale; the functions here cross accounts, and only a backup may.
 */

export function listEveryInstrument(db: Db): Instrument[] {
  const rows: unknown[] = db.prepare(`SELECT ${INSTRUMENT_COLUMNS} FROM instruments ORDER BY account_id, symbol`).all()
  return rows.map((row) => InstrumentSchema.parse(row))
}

/**
 * **A restore replaces every definition, and says so.** The accounts were deleted a moment ago and their definitions
 * went with them by cascade, so this removes nothing in a journal; it is here so that what a restore leaves is the
 * backup's definitions *by this statement*, not by whatever else may have written one since the accounts came back.
 */
export function deleteEveryInstrument(db: Db): number {
  return db.prepare('DELETE FROM instruments').run().changes
}

const HISTORY_COLUMNS = 'id, account_id, symbol, confirmed_login, confirmed_at, replaced_at, replaced_by_fill_ticket'

/** Every MetaTrader confirmation a fill replaced (D-307), beside the definitions it is about. */
export function listConfirmationHistory(db: Db): ConfirmationHistory[] {
  const rows: unknown[] = db.prepare(`SELECT ${HISTORY_COLUMNS} FROM instrument_confirmation_history ORDER BY account_id, symbol, replaced_at, id`).all()
  return rows.map((row) => ConfirmationHistorySchema.parse(row))
}

/** A history row from a backup, as it was. */
export function putBackConfirmationHistory(db: Db, history: ConfirmationHistory): void {
  db.prepare(
    `INSERT INTO instrument_confirmation_history (${HISTORY_COLUMNS})
     VALUES (@id, @account_id, @symbol, @confirmed_login, @confirmed_at, @replaced_at, @replaced_by_fill_ticket)`,
  ).run(ConfirmationHistorySchema.parse(history))
}
