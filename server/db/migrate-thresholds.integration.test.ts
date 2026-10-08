import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import type { Account } from '../../shared/schemas/account.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'

/**
 * **Migration 0005 against a journal that already has an account in it** (D-138).
 *
 * §7's rule for a migration: a fixture that is convenient is a fixture that is empty. `makeTempDb`
 * migrates an empty database, where 0005's `UPDATE accounts` touches nothing and its column CHECKs are
 * tested against no rows — which is exactly not the situation it runs in on the real journal. So the
 * database here stops at 0004, gets an account written the way 0004 would have written it, and only
 * then has 0005 applied to it — 0005 alone, see `applyOnly` below.
 */

let temp: TempDb
let scratch: string
let journal: Db

const BEFORE_0005 = ['0001_init.sql', '0002_plan_and_instruments.sql', '0003_price_needs_its_instrument.sql', '0004_index_plan_link.sql']

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0005-'))
  for (const file of BEFORE_0005) {
    fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  }
  journal = openDb(path.join(temp.dataRoot, 'at-0004.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE_0005)
})

afterEach(() => {
  journal.close()
  temp.cleanup()
  fs.rmSync(scratch, { recursive: true, force: true })
})

/**
 * **Applies 0005 and stops** — corrected on day 18, as part of the audit `migrate-soft-delete` set off.
 *
 * This read `migrateDeliberately(journal, MIGRATIONS_DIR)`, so it applied every migration written after 0005 too and
 * asserted the state they produced: the `daily_loss_max_bp: 300` below came from **0006**, in a test
 * titled for 0005. That is a test asserting things about migrations that did not exist when it was
 * written — true by luck until one of them disagrees, which is exactly how 0008's index came to fail a
 * test about 0007.
 *
 * **What scoping costs, and where the lost property went.** The row was read back with `getAccount`, to
 * prove it survives into the **real** schema. That cannot work at the 0005 state: `getAccount` SELECTs an
 * explicit column list, so it asks for `daily_loss_max_bp` and `mt5_account_number` and the statement
 * fails before Zod is reached. So these two read raw SQL. The property they gave up — today's repository
 * reading a migrated old journal — is `migrate-rebuild.integration.test.ts`'s subject, where the whole
 * directory is named in the title and the assertions are deliberately unpinned. That is the honest home
 * for it.
 */
function applyOnly(migration: string): string[] {
  fs.copyFileSync(path.join(MIGRATIONS_DIR, migration), path.join(scratch, migration))
  return migrateDeliberately(journal, scratch)
}

const THRESHOLDS_MIGRATION = '0005_account_thresholds.sql'

/** The account as the table holds it at 0005 — raw, because the repository's SELECT is ahead of it. */
function readAt0005(id: string): unknown {
  return journal
    .prepare(
      `SELECT id, name, account_type, broker, currency, opened_on, initial_balance_minor,
              risk_pct_max_bp, rr_min_hundredths, created_at, updated_at
         FROM accounts WHERE id = ?`,
    )
    .get(id)
}

/** The columns 0006 and 0008 add — absent from this database, so absent from what it is compared to. */
const ADDED_AFTER_0005 = ['daily_loss_max_bp', 'mt5_account_number', 'archived_at']

function expectedAt0005(
  account: Account,
  thresholds: { risk_pct_max_bp: number | null; rr_min_hundredths: number | null },
): Record<string, unknown> {
  const at0005 = Object.entries(account).filter(([column]) => !ADDED_AFTER_0005.includes(column))
  return { ...Object.fromEntries(at0005), ...thresholds }
}

describe('0005 on a journal that already exists', () => {
  it('adds both thresholds and seeds the existing account with 1.00% and 2.00', () => {
    const account = makeAccount({ name: 'Initial' })
    journal
      .prepare(
        `INSERT INTO accounts (id, name, account_type, broker, currency, opened_on,
                               initial_balance_minor, created_at, updated_at)
         VALUES (@id, @name, @account_type, @broker, @currency, @opened_on,
                 @initial_balance_minor, @created_at, @updated_at)`,
      )
      .run({ ...account, risk_pct_max_bp: undefined, rr_min_hundredths: undefined })

    expect(applyOnly(THRESHOLDS_MIGRATION)).toEqual([THRESHOLDS_MIGRATION])

    // Every other column untouched, and the two new ones seeded with his own written rules.
    expect(readAt0005(account.id)).toEqual(
      expectedAt0005(account, { risk_pct_max_bp: 100, rr_min_hundredths: 200 }),
    )
  })

  it('leaves an account created afterwards without thresholds', () => {
    applyOnly(THRESHOLDS_MIGRATION)
    const later = makeAccount()
    journal
      .prepare(
        `INSERT INTO accounts (id, name, account_type, broker, currency, opened_on,
                               initial_balance_minor, created_at, updated_at)
         VALUES (@id, @name, @account_type, @broker, @currency, @opened_on,
                 @initial_balance_minor, @created_at, @updated_at)`,
      )
      .run({ ...later, risk_pct_max_bp: undefined, rr_min_hundredths: undefined })

    expect(readAt0005(later.id)).toEqual(
      expectedAt0005(later, { risk_pct_max_bp: null, rr_min_hundredths: null }),
    )
  })
})
