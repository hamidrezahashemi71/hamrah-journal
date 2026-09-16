import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { openDb, type Db } from './connection.ts'
import { migrate, MIGRATIONS_DIR } from './migrate.ts'
import { getAccount } from '../repository/accounts.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'

/**
 * **Migration 0005 against a journal that already has an account in it** (D-138).
 *
 * §7's rule for a migration: a fixture that is convenient is a fixture that is empty. `makeTempDb`
 * migrates an empty database, where 0005's `UPDATE accounts` touches nothing and its column CHECKs are
 * tested against no rows — which is exactly not the situation it runs in on the real journal. So the
 * database here stops at 0004, gets an account written the way 0004 would have written it, and only
 * then meets the real migrations directory.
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
  expect(migrate(journal, scratch)).toEqual(BEFORE_0005)
})

afterEach(() => {
  journal.close()
  temp.cleanup()
  fs.rmSync(scratch, { recursive: true, force: true })
})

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

    // 0005 first, and whatever came after it: the row is read through today's schema (0006 seeds 3.00%, D-205).
    expect(migrate(journal, MIGRATIONS_DIR)[0]).toBe('0005_account_thresholds.sql')

    // Every other column untouched, the two new ones seeded — read back through the real schema.
    expect(getAccount(journal, account.id)).toEqual({
      ...account,
      risk_pct_max_bp: 100,
      rr_min_hundredths: 200,
      daily_loss_max_bp: 300,
    })
  })

  it('leaves an account created afterwards without thresholds', () => {
    migrate(journal, MIGRATIONS_DIR)
    const later = makeAccount()
    journal
      .prepare(
        `INSERT INTO accounts (id, name, account_type, broker, currency, opened_on,
                               initial_balance_minor, created_at, updated_at)
         VALUES (@id, @name, @account_type, @broker, @currency, @opened_on,
                 @initial_balance_minor, @created_at, @updated_at)`,
      )
      .run({ ...later, risk_pct_max_bp: undefined, rr_min_hundredths: undefined })

    expect(getAccount(journal, later.id)).toEqual(later)
  })
})
