import { ScanAccountSchema, type ScanAccount, type ScanConsent } from '../../shared/schemas/scan-account.ts'
import type { Db } from '../db/connection.ts'

/**
 * **All SQL for `scan_accounts`** (migration 0093, SCAN-1, D-1192) — each account's switch of «تصویر بازار» and the consent
 * it was last turned on under. The table's one writer is `setScanSwitch`; a restore's `putBackScanAccount` is the other.
 *
 * - **An ON press is an UPSERT** (`ON CONFLICT … DO UPDATE`), never `INSERT OR REPLACE`, which deletes the row it meets and
 *   would let a broken CHECK pass as a replacement: the row's every value is the press's, the CHECKs judge it either way.
 * - **An OFF press writes `writes` alone**, and nothing at all when there is no row: it keeps the consent it was on under
 *   (off never deletes, rule 3), names no moment, and so a clock stepped back can never refuse it (0088's lesson, D-1119).
 * - **No delete function**: the row goes only with its account (CASCADE).
 * - Every row passes its schema both ways; the instant arrives as an argument — this layer has no clock.
 */
const COLUMNS = 'account_id, writes, consent_version, consented_at, consented_folder'

const rowOf = (row: unknown): ScanAccount => ScanAccountSchema.parse(row)

/** The account's switch, or null when he never turned it on. */
export function getScanAccount(db: Db, accountId: string): ScanAccount | null {
  const row: unknown = db.prepare(`SELECT ${COLUMNS} FROM scan_accounts WHERE account_id = ?`).get(accountId)
  return row === undefined ? null : rowOf(row)
}

/** A press of the switch: ON with the consent it is given under, or OFF. */
export type ScanPress = { readonly on: true; readonly consent: ScanConsent } | { readonly on: false }

/** **The one writer**: an ON press writes the whole row; an OFF press `writes = 0` alone. Answers the row as it stands after. */
export function setScanSwitch(db: Db, accountId: string, press: ScanPress): ScanAccount | null {
  if (press.on) {
    // Each field named, never the consent spread: an object wider than its type would carry another account or `writes: 0`.
    const { consent_version, consented_at, consented_folder } = press.consent
    const row = ScanAccountSchema.parse({ account_id: accountId, writes: 1, consent_version, consented_at, consented_folder })
    db.prepare(`INSERT INTO scan_accounts (${COLUMNS}) VALUES (@account_id, @writes, @consent_version, @consented_at, @consented_folder)
                ON CONFLICT (account_id) DO UPDATE SET writes = excluded.writes, consent_version = excluded.consent_version,
                  consented_at = excluded.consented_at, consented_folder = excluded.consented_folder`).run(row)
  } else {
    db.prepare('UPDATE scan_accounts SET writes = 0 WHERE account_id = ?').run(accountId)
  }
  return getScanAccount(db, accountId)
}

/** Every row as a backup holds it — by account, so two backups of one journal are byte-equal. */
export function listAllScanAccounts(db: Db): ScanAccount[] {
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM scan_accounts ORDER BY account_id`).all()
  return rows.map(rowOf)
}

/** A row as it was, by a restore — a plain INSERT: the accounts were put back a moment ago with none, so a second is loud. */
export function putBackScanAccount(db: Db, row: ScanAccount): void {
  db.prepare(`INSERT INTO scan_accounts (${COLUMNS}) VALUES (@account_id, @writes, @consent_version, @consented_at, @consented_folder)`).run(ScanAccountSchema.parse(row))
}
