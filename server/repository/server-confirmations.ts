import { InstrumentSchema, type Instrument } from '../../shared/schemas/instrument.ts'
import type { Db } from '../db/connection.ts'
import { INSTRUMENT_COLUMNS } from './instruments.ts'

/**
 * **The fill-proved confirmations other accounts hold on one broker server** (TERM-1 item 1, D-831) — the one read of
 * `instruments` across accounts outside a backup, the exception `instruments.ts` names.
 *
 * Read for one purpose: a new login on a server another login already proved a symbol on (Alpari-MT5-Demo 53238766
 * after 53196379) takes that evidence, judged again against its own reading (`shared/instrument-auto.ts`), instead of
 * waiting for a trade. Only MANUAL rows — a real fill stored with them — and only rows whose reading names the server:
 * a row carried over by 0027 recorded no server, so nothing can say which server it was proved on, and it is not used.
 * Archived accounts count: a proof does not stop being one when its account is put away. Never this account's own.
 */
export function listServerConfirmations(db: Db, server: string, exceptAccountId: string): Instrument[] {
  const rows: unknown[] = db
    .prepare(
      `SELECT ${INSTRUMENT_COLUMNS} FROM instruments
        WHERE value_source = 'MANUAL' AND spec_server = ? AND account_id <> ?
        ORDER BY symbol, created_at`,
    )
    .all(server, exceptAccountId)
  return rows.map((row) => InstrumentSchema.parse(row))
}
