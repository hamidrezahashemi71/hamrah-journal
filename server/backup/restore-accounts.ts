import { definitionsOfAnOlderBackup } from '../../shared/definitions-before-0027.ts'
import type { Backup } from '../../shared/schemas/backup.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { createAccount } from '../repository/accounts.ts'
import { defineInstrument } from '../repository/define-instrument.ts'
import { deleteEveryInstrument, putBackConfirmationHistory } from '../repository/instrument-records.ts'

/**
 * **A backup's accounts, each with its own definitions of its symbols** (migration 0027, INSTR-1; D-261's gate).
 *
 * Together and before any card, because a card names only a symbol its own account defines (0027's
 * `symbol_is_defined_on_its_account`) — an account put back without its definitions could not take its cards.
 *
 * - **A backup that holds its definitions** gets exactly those back, with the evidence on them and the confirmations
 *   a fill replaced. `BackupSchema` has already refused a card that names what its account does not define.
 * - **A backup from before 0027 holds none**, because every account was then priced by the same two seeded rows.
 *   Each of its accounts that holds a card naming a symbol takes those two — 0027's own rule, so a journal restored
 *   from an old backup is the journal 0027 would have made of it. A symbol outside those two cannot be in such a
 *   backup; if one is, its card is refused by the foreign key and the whole restore rolls back, naming it.
 *
 * `deleteEveryInstrument` removes nothing in a journal — the accounts were deleted a moment ago and their definitions
 * went by cascade — and is there so that what stands afterwards is the backup's by this statement.
 */
export function putBackAccounts(db: Db, journal: Backup, now: Date): void {
  for (const account of journal.accounts) createAccount(db, account)
  deleteEveryInstrument(db)
  for (const row of journal.instruments ?? definitionsOfAnOlderBackup(journal.cards, nowIsoWithOffset(now))) {
    const written = defineInstrument(db, row)
    if (!written.ok) throw new Error(`the backup defines ${row.symbol} twice on one account`)
  }
  for (const row of journal.instrument_confirmation_history ?? []) putBackConfirmationHistory(db, row)
}
