import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { makeAccount } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'

/**
 * **0009 meeting a journal that already binds two accounts to one login** (D-244).
 *
 * A migration runs at server start, so the way it fails is the way the app fails to come up. A raw
 * `UNIQUE constraint failed: index 'idx_accounts_mt5'` at that moment names a thing he has never heard
 * of; the pre-check names what happened and where to fix it.
 *
 * **What it cannot do, and this is why the repository refusal exists too:** SQLite's `RAISE()` takes a
 * string *literal*, so no error raised from SQL can interpolate the account names or the login. The
 * sentence is therefore general and the repository's `AccountBindingTaken` is what names the other
 * account — on every path this is actually reachable from.
 */
// The migrations BEFORE 0009, as its name says — a journal at 0008. Until SIM-1 this read "every file but 0009", which
// held only while no later migration touched 0009's index: 0045 rebuilds `accounts` and recreates it (D-737).
const BEFORE_0009 = fs
  .readdirSync(MIGRATIONS_DIR)
  .filter((file) => file.endsWith('.sql') && file < '0009')
  .sort()

const BINDING_MIGRATION = '0009_one_account_per_broker_login.sql'

let temp: TempDb
let scratch: string
let journal: Db

const applyOnly0009 = (): string[] => {
  fs.copyFileSync(path.join(MIGRATIONS_DIR, BINDING_MIGRATION), path.join(scratch, BINDING_MIGRATION))
  return migrateDeliberately(journal, scratch)
}

/** Raw, naming only the columns 0008 left: the repository refuses what this test has to create. */
function insertAt0008(account: ReturnType<typeof makeAccount>): void {
  journal
    .prepare(
      `INSERT INTO accounts (id, name, account_type, broker, currency, opened_on,
                             initial_balance_minor, mt5_account_number, created_at, updated_at)
       VALUES (@id, @name, @account_type, @broker, @currency, @opened_on,
               @initial_balance_minor, @mt5_account_number, @created_at, @updated_at)`,
    )
    .run(account)
}

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0009-'))
  for (const file of BEFORE_0009) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0008.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE_0009)
})

afterEach(() => {
  journal.close()
  temp.cleanup()
  fs.rmSync(scratch, { recursive: true, force: true })
})

describe('0009 on a journal that already exists', () => {
  it('applies cleanly when every binding is distinct, and when none is set', () => {
    insertAt0008(makeAccount({ name: 'Prop', mt5_account_number: 53_080_421 }))
    insertAt0008(makeAccount({ name: 'Live', mt5_account_number: 12_345_678 }))
    insertAt0008(makeAccount({ name: 'Unbound' }))
    insertAt0008(makeAccount({ name: 'Also unbound' }))

    expect(applyOnly0009()).toEqual([BINDING_MIGRATION])
  })

  /** The refusal is a sentence, and it says what to do — not `UNIQUE constraint failed`. */
  it('refuses a journal with two accounts on one login, saying what to do about it', () => {
    insertAt0008(makeAccount({ name: 'Prop', mt5_account_number: 53_080_421 }))
    insertAt0008(makeAccount({ name: 'Typo', mt5_account_number: 53_080_421 }))

    expect(() => applyOnly0009()).toThrow(/clear the MetaTrader account number on one of them/)
  })

  /** And it applies nothing: a refused migration must leave the journal exactly as it was. */
  it('records nothing and creates no index when it refuses', () => {
    insertAt0008(makeAccount({ name: 'Prop', mt5_account_number: 53_080_421 }))
    insertAt0008(makeAccount({ name: 'Typo', mt5_account_number: 53_080_421 }))

    expect(() => applyOnly0009()).toThrow()

    const applied = journal.prepare('SELECT version FROM schema_migrations WHERE version = ?').get(BINDING_MIGRATION)
    expect(applied).toBeUndefined()
    expect(
      journal.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'idx_accounts_mt5'").get(),
    ).toBeUndefined()
  })
})
