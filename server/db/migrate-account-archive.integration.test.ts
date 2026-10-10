import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { getAccount, listAccounts } from '../repository/accounts.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0016 against a journal that already has accounts in it** (UX-1 item 4, D-366).
 *
 * §7's rule for a migration: stop at 0015, write accounts the way 0015 left the table, then meet the real 0016. On his
 * journal that is every account he has — the old Alpari among them — and each must come through with every column it
 * had and read as not archived. `ALTER TABLE … ADD COLUMN` only, so nothing is rebuilt and no cascade can fire.
 */
const ARCHIVE_MIGRATION = '0016_account_archive.sql'
const BEFORE_0016 = fs
  .readdirSync(MIGRATIONS_DIR)
  .filter((file) => file.endsWith('.sql') && file < ARCHIVE_MIGRATION)
  .sort()

let temp: TempDb
let scratch: string
let journal: Db

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0016-'))
  for (const file of BEFORE_0016) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0015.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE_0016)
})

afterEach(() => {
  journal.close()
  temp.cleanup()
  fs.rmSync(scratch, { recursive: true, force: true })
})

/** Raw, naming only the columns 0015 left: the repository would write `archived_at`, which this table has not got. */
function insertAt0015(account: ReturnType<typeof makeAccount>): void {
  journal
    .prepare(
      `INSERT INTO accounts (id, name, account_type, broker, currency, opened_on, initial_balance_minor,
                             risk_pct_max_bp, rr_min_hundredths, daily_loss_max_bp, mt5_account_number, created_at, updated_at)
       VALUES (@id, @name, @account_type, @broker, @currency, @opened_on, @initial_balance_minor,
               @risk_pct_max_bp, @rr_min_hundredths, @daily_loss_max_bp, @mt5_account_number, @created_at, @updated_at)`,
    )
    .run(account)
}

describe('0016 on a journal that already exists', () => {
  // It was the last until 0017 (23C-2); `migrate-trade-stops` now holds which is last.
  it('is the one after 0015, and the one before 0017', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(all[all.indexOf(ARCHIVE_MIGRATION) + 1]).toBe('0017_trade_stops.sql')
    expect(BEFORE_0016.at(-1)).toBe('0015_balance_closures_clock.sql')
  })

  it('keeps every account and every column, and none reads as archived', () => {
    const alpari = makeAccount({ name: 'Alpari-MT5-Demo-53080421', mt5_account_number: 53_080_421, risk_pct_max_bp: 100 })
    const demo = makeAccount({ name: 'Alpari demo', mt5_account_number: 53_196_379, daily_loss_max_bp: 300 })
    insertAt0015(alpari)
    insertAt0015(demo)

    fs.copyFileSync(path.join(MIGRATIONS_DIR, ARCHIVE_MIGRATION), path.join(scratch, ARCHIVE_MIGRATION))
    expect(migrateDeliberately(journal, scratch)).toEqual([ARCHIVE_MIGRATION])

    expect(listAccounts(journal)).toEqual([alpari, demo])
    expect(getAccount(journal, alpari.id)?.archived_at).toBeNull()
  })
})
