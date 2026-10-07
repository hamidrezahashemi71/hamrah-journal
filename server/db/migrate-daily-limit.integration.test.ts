import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { takeBackup } from '../backup/export.ts'
import { restoreNewestBackup } from '../backup/restore.ts'
import { createAccount, getAccount, listAccounts, updateAccount } from '../repository/accounts.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'

/**
 * **Migration 0006 against a journal that already has an account in it** (14, D-205).
 *
 * §7's rule for a migration, as 0005's test applies it: the database stops at 0005, holds an account written the
 * way 0005 left it — his two rules included — and only then meets the real directory. On the real journal that is
 * one account, and the question is whether it keeps everything and gains exactly 3.00%.
 */
const BEFORE_0006 = [
  '0001_init.sql',
  '0002_plan_and_instruments.sql',
  '0003_price_needs_its_instrument.sql',
  '0004_index_plan_link.sql',
  '0005_account_thresholds.sql',
]

let temp: TempDb
let scratch: string
let journal: Db

const INSERT_AT_0005 = `INSERT INTO accounts (id, name, account_type, broker, currency, opened_on, initial_balance_minor,
                                              risk_pct_max_bp, rr_min_hundredths, created_at, updated_at)
                       VALUES (@id, @name, @account_type, @broker, @currency, @opened_on, @initial_balance_minor,
                               @risk_pct_max_bp, @rr_min_hundredths, @created_at, @updated_at)`

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0006-'))
  for (const file of BEFORE_0006) {
    fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  }
  journal = openDb(path.join(temp.dataRoot, 'at-0005.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE_0006)
})

afterEach(() => {
  journal.close()
  temp.cleanup()
  fs.rmSync(scratch, { recursive: true, force: true })
})

const LIMIT_MIGRATION = '0006_daily_loss_limit.sql'

/**
 * **0006 and nothing after it** — corrected on day 18, in the audit `migrate-soft-delete` set off.
 *
 * This file read `migrateDeliberately(journal, MIGRATIONS_DIR)`, which applies every migration written after 0006 as
 * well, so a test titled for 0006 asserted a state that later migrations produced. Held by luck until one
 * of them disagreed — which is exactly how 0008's index came to fail a test about 0007.
 */
function applyOnly0006(): string[] {
  fs.copyFileSync(path.join(MIGRATIONS_DIR, LIMIT_MIGRATION), path.join(scratch, LIMIT_MIGRATION))
  return migrateDeliberately(journal, scratch)
}

/**
 * Everything, deliberately — for the cases below whose subject is the **column's behaviour** rather than
 * the migration's, and which therefore go through the real repository. `createAccount` INSERTs today's
 * full column list, so those cases cannot run against a half-migrated journal at all.
 */
function bringUpToDate(): void {
  migrateDeliberately(journal, MIGRATIONS_DIR)
}

describe('0006 on a journal that already exists', () => {
  it('keeps every column of the existing account and seeds it with a 3.00% daily limit', () => {
    const account = makeAccount({ name: 'His account', risk_pct_max_bp: 100, rr_min_hundredths: 200 })
    journal.prepare(INSERT_AT_0005).run(account)

    expect(applyOnly0006()).toEqual([LIMIT_MIGRATION])

    // Read raw: the repository's SELECT names columns that later migrations add, so it is ahead of this
    // database. Every column 0005 left, untouched, plus exactly the 3.00% 0006 seeds.
    expect(
      journal
        .prepare(
          `SELECT id, name, account_type, broker, currency, opened_on, initial_balance_minor,
                  risk_pct_max_bp, rr_min_hundredths, daily_loss_max_bp, created_at, updated_at
             FROM accounts WHERE id = ?`,
        )
        .get(account.id),
    ).toEqual({
      id: account.id,
      name: 'His account',
      account_type: account.account_type,
      broker: account.broker,
      currency: account.currency,
      opened_on: account.opened_on,
      initial_balance_minor: account.initial_balance_minor,
      risk_pct_max_bp: 100,
      rr_min_hundredths: 200,
      daily_loss_max_bp: 300,
      created_at: account.created_at,
      updated_at: account.updated_at,
    })
  })
})

/**
 * **The column, once the journal is fully migrated.** These use the real repository, so they need today's
 * schema; their subject is the CHECK and the patch behaviour, not what 0006 did to an existing row. They
 * were filed under the 0006 heading above, which misattributed them.
 */
describe('the daily limit, once every migration has run', () => {
  it('leaves an account created afterwards with no limit', () => {
    bringUpToDate()
    const later = createAccount(journal, makeAccount())
    expect(getAccount(journal, later.id)?.daily_loss_max_bp).toBeNull()
  })

  it.each([
    ['zero', 0],
    ['above 100.00%', 10_001],
    ['negative', -300],
  ])('refuses a limit of %s at the table, not only at the schema', (_label, value) => {
    bringUpToDate()
    const account = createAccount(journal, makeAccount())
    expect(() =>
      journal.prepare('UPDATE accounts SET daily_loss_max_bp = ? WHERE id = ?').run(value, account.id),
    ).toThrow(/CHECK constraint failed/)
  })

  it('accepts the two ends of the range, and clears back to no limit', () => {
    bringUpToDate()
    const account = createAccount(journal, makeAccount({ daily_loss_max_bp: 1 }))
    expect(updateAccount(journal, account.id, { daily_loss_max_bp: 10_000 }, account.updated_at)?.daily_loss_max_bp).toBe(10_000)
    expect(updateAccount(journal, account.id, { daily_loss_max_bp: null }, account.updated_at)?.daily_loss_max_bp).toBeNull()
  })

  it('a patch that does not name the limit leaves it as it was (D-139)', () => {
    bringUpToDate()
    const account = createAccount(journal, makeAccount({ daily_loss_max_bp: 250 }))
    expect(updateAccount(journal, account.id, { name: 'Renamed' }, account.updated_at)?.daily_loss_max_bp).toBe(250)
  })
})

/**
 * **A backup written before 0006 still restores**, with no limit set — the row schema's `default(null)` is what
 * stands between an older backup and a refusal, exactly as for 0005's keys.
 */
describe('a backup from before the daily limit existed', () => {
  it('restores, with no limit', () => {
    const backupsRoot = path.join(temp.dataRoot, 'backups')
    createAccount(temp.db, makeAccount({ name: 'Older backup', daily_loss_max_bp: 300 }))
    const at = new Date('2026-09-16T08:00:00Z')
    takeBackup(temp.db, backupsRoot, temp.mediaRoot, at)

    const [folder] = fs.readdirSync(backupsRoot)
    const file = path.join(backupsRoot, String(folder), 'journal.json')
    const written = JSON.parse(fs.readFileSync(file, 'utf8')) as { accounts: Record<string, unknown>[] }
    for (const account of written.accounts) delete account.daily_loss_max_bp
    fs.writeFileSync(file, JSON.stringify(written), 'utf8')

    restoreNewestBackup(temp.db, backupsRoot, temp.mediaRoot, new Date('2026-09-16T09:00:00Z'))

    const [restored] = listAccounts(temp.db)
    expect(restored?.name).toBe('Older backup')
    expect(restored?.daily_loss_max_bp).toBeNull()
  })

  it('and a current backup carries the limit through', () => {
    const backupsRoot = path.join(temp.dataRoot, 'backups')
    createAccount(temp.db, makeAccount({ daily_loss_max_bp: 275 }))
    takeBackup(temp.db, backupsRoot, temp.mediaRoot, new Date('2026-09-16T08:00:00Z'))
    restoreNewestBackup(temp.db, backupsRoot, temp.mediaRoot, new Date('2026-09-16T09:00:00Z'))
    expect(listAccounts(temp.db)[0]?.daily_loss_max_bp).toBe(275)
  })
})
