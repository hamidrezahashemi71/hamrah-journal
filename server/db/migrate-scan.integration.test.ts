import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { ScanAccountSchema } from '../../shared/schemas/scan-account.ts'
import { createAccount, deleteAccount } from '../repository/accounts.ts'
import { getScanAccount, listAllScanAccounts, setScanSwitch } from '../repository/scan-accounts.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0093 on a journal that already exists, and what its table holds** (SCAN-1, D-1192): one new table,
 * `scan_accounts` — no other object touched, no row moved — and each of its CHECKs, asked by raw SQL on the LATEST schema
 * (a restore inserts rows directly, and a later rebuild that forgets one goes red here). What the table takes, the row's
 * schema takes, and what it refuses the schema refuses: one shape, held twice, so a backup's pre-flight refuses a damaged
 * row before a restore copies a single image.
 *
 * Red-proofs, each against this file alone: a CHECK taken out of the DDL (`writes IN (0, 1)`); an OFF press that inserts a row.
 */
const MIGRATION = '0093_scan.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()
const AT = '2026-12-15T08:30:00.000Z'
const FOLDER = 'C:\\Forex Trading\\journal-exports\\scan'
const CONSENT = { consent_version: 1, consented_at: AT, consented_folder: FOLDER } as const

let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

describe('0093 on a journal that already exists', () => {
  let scratch: string
  let journal: Db
  beforeEach(() => {
    scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0093-'))
    for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
    journal = openDb(path.join(temp.dataRoot, 'at-0092.db'))
    expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
    createAccount(journal, makeAccount({ name: 'Alpari-25K' }))
  })
  afterEach(() => {
    journal.close()
    fs.rmSync(scratch, { recursive: true, force: true })
  })
  const schema = (): { name: string; sql: string | null }[] => journal.prepare('SELECT name, sql FROM sqlite_master ORDER BY type, name').all() as { name: string; sql: string | null }[]
  const everything = (): Record<string, unknown[]> => {
    const tables = (journal.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name <> 'schema_migrations' ORDER BY name").all() as { name: string }[]).map((row) => row.name)
    return Object.fromEntries(tables.map((table) => [table, journal.prepare(`SELECT * FROM ${table}`).all()]))
  }

  it('is the one after 0092', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(all[all.indexOf(MIGRATION) - 1]).toBe('0092_setup_bulk.sql')
  })

  it('adds one table and its key’s own index, empty — and changes no other object and no row', () => {
    const [objects, before] = [schema(), everything()]
    fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
    expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])

    const added = schema().filter((object) => !objects.some((one) => one.name === object.name)).map((object) => object.name).sort()
    expect(added).toEqual(['scan_accounts', 'sqlite_autoindex_scan_accounts_1'])
    expect(schema().filter((object) => !added.includes(object.name))).toEqual(objects)
    expect(everything()).toEqual({ ...before, scan_accounts: [] })
    expect(journal.prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' AND sql LIKE '%scan_accounts%'").all()).toEqual([])
    expect(journal.pragma('foreign_key_check')).toEqual([])
    expect(journal.pragma('integrity_check')).toEqual([{ integrity_check: 'ok' }])
  })
})

describe('what the table holds, on the latest schema', () => {
  let accountId: string
  beforeEach(() => { accountId = createAccount(temp.db, makeAccount({ name: 'Alpari-25K' })).id })

  const row = (change: Record<string, unknown> = {}): Record<string, unknown> => ({ account_id: accountId, writes: 1, ...CONSENT, ...change })
  /** Whether the table takes the row — and, when it does not, what it names. Each taken row is removed again. */
  const asked = (change: Record<string, unknown> = {}): string => {
    try {
      temp.db.prepare('INSERT INTO scan_accounts (account_id, writes, consent_version, consented_at, consented_folder) VALUES (@account_id, @writes, @consent_version, @consented_at, @consented_folder)').run(row(change))
      temp.db.prepare('DELETE FROM scan_accounts').run()
      return 'taken'
    } catch (error) {
      return (error as Error).message.replace('CHECK constraint failed: ', '')
    }
  }
  /** What the row's schema says of the same values, as the table's answer would read. */
  const parsed = (change: Record<string, unknown>): boolean => ScanAccountSchema.safeParse(row(change)).success

  it('is empty in a raw journal: no account has a switch until he turns one on (C17)', () => {
    expect(listAllScanAccounts(temp.db)).toEqual([])
    expect(getScanAccount(temp.db, accountId)).toBeNull()
  })

  it('takes a switch on or off, and the row’s schema takes it too', () => {
    // Feb 30 and T24 are read alike by SQLite and `Date.parse` (0088's form): both sides take them, so a side tightened alone is red.
    for (const change of [{}, { writes: 0 }, { consent_version: 1_000_000 }, { consented_at: '2026-12-15T08:30:00Z' }, { consented_at: '2026-02-30T00:00:00Z' }, { consented_at: '2026-01-01T24:00:00Z' }]) {
      expect([asked(change), parsed(change)], JSON.stringify(change)).toEqual(['taken', true])
    }
  })

  it.each([
    ['writes 2', { writes: 2 }, 'scan_writes_is_a_switch'], ['writes -1', { writes: -1 }, 'scan_writes_is_a_switch'],
    ['writes 0.5', { writes: 0.5 }, 'scan_writes_is_a_switch'], ['writes as a word', { writes: 'on' }, 'scan_writes_is_a_switch'],
    ['version 0', { consent_version: 0 }, 'scan_consent_version_is_a_version'],
    ['version past the most', { consent_version: 1_000_001 }, 'scan_consent_version_is_a_version'],
    ['version 1.5', { consent_version: 1.5 }, 'scan_consent_version_is_a_version'],
    ['an offset', { consented_at: '2026-12-15T12:00:00.000+03:30' }, 'scan_consented_at_is_utc'],
    ['one digit of fraction', { consented_at: '2026-12-15T08:30:00.1Z' }, 'scan_consented_at_is_utc'],
    ['six digits of fraction', { consented_at: '2026-12-15T08:30:00.123456Z' }, 'scan_consented_at_is_utc'],
    ['a space for the T', { consented_at: '2026-12-15 08:30:00.000Z' }, 'scan_consented_at_is_utc'],
    ['month 13', { consented_at: '2026-13-15T08:30:00.000Z' }, 'scan_consented_at_is_utc'],
    ['a folder of 2', { consented_folder: 'C:' }, 'scan_consented_folder_is_a_path'],
    ['a folder of 1025', { consented_folder: `C:\\${'a'.repeat(1022)}` }, 'scan_consented_folder_is_a_path'],
    ['a folder of 1025 code points, astral', { consented_folder: `C:\\${'𝔸'.repeat(1022)}` }, 'scan_consented_folder_is_a_path'],
    ['a TAB', { consented_folder: `${FOLDER}\tx` }, 'scan_consented_folder_is_a_path'],
    ['a line feed at its end', { consented_folder: `${FOLDER}\n` }, 'scan_consented_folder_is_a_path'],
    ['0x01 at its start', { consented_folder: `\u0001${FOLDER}` }, 'scan_consented_folder_is_a_path'],
    ['0x1F', { consented_folder: `${FOLDER}\u001F` }, 'scan_consented_folder_is_a_path'],
    ['a NUL in its middle', { consented_folder: `${FOLDER}\u0000more` }, 'scan_consented_folder_is_a_path'],
    ['a NUL at its end', { consented_folder: `${FOLDER}\u0000` }, 'scan_consented_folder_is_a_path'],
    ['a short account id', { account_id: 'abc' }, 'scan_account_is_an_id'],
  ])('refuses %s — and so does the row’s schema', (_name, change, constraint) => {
    expect([asked(change), parsed(change)]).toEqual([constraint, false])
  })

  it('refuses every C0 control, at the start, the middle and the end of a folder — and so does the row’s schema', () => {
    for (let code = 0; code < 0x20; code += 1) {
      const control = String.fromCharCode(code)
      for (const folder of [`${control}${FOLDER}`, `C:\\a${control}b`, `${FOLDER}${control}`]) {
        expect([asked({ consented_folder: folder }), parsed({ consented_folder: folder })], `0x${code.toString(16)}`).toEqual(['scan_consented_folder_is_a_path', false])
      }
    }
  })

  it.each([
    ['a folder of 3', 'C:\\'], ['a folder of 1024', `C:\\${'a'.repeat(1021)}`], ['1024 code points, astral', `C:\\${'𝔸'.repeat(1021)}`],
    ['a Farsi folder', 'D:\\ژورنال\\خروجی'], ['brackets and a hyphen', 'C:\\[1]-x'], ['DEL and a C1 code', 'C:\\a\u007Fb\u0085c'],
    ['a UNC path', '\\\\server\\share\\scan'],
  ])('keeps %s — and so does the row’s schema', (_name, folder) => {
    expect([asked({ consented_folder: folder }), parsed({ consented_folder: folder })]).toEqual(['taken', true])
  })

  it('a lone surrogate in a folder: the driver would store U+FFFD, so the row’s schema refuses it before any write', () => {
    for (const folder of ['C:\\a\uD800b', 'C:\\a\uDC00b']) expect(parsed({ consented_folder: folder }), JSON.stringify(folder)).toBe(false)
  })

  it('refuses an account the journal does not hold, and goes with its account', () => {
    expect(asked({ account_id: '3f2504e0-4f89-41d3-9a0c-0305e82c3399' })).toBe('FOREIGN KEY constraint failed')
    setScanSwitch(temp.db, accountId, { on: true, consent: CONSENT })
    expect(deleteAccount(temp.db, temp.mediaRoot, accountId)).not.toBeNull()
    expect(listAllScanAccounts(temp.db)).toEqual([])
  })
})

describe('the one writer', () => {
  let accountId: string
  beforeEach(() => { accountId = createAccount(temp.db, makeAccount({ name: 'Alpari-25K' })).id })
  const count = (): number => (temp.db.prepare('SELECT COUNT(*) AS n FROM scan_accounts').get() as { n: number }).n

  it('an ON press writes the whole row; a second ON press writes the whole row again, in place', () => {
    expect(setScanSwitch(temp.db, accountId, { on: true, consent: CONSENT })).toEqual({ account_id: accountId, writes: 1, ...CONSENT })
    const again = { consent_version: 2, consented_at: '2026-12-16T09:00:00.000Z', consented_folder: 'D:\\exports\\scan' }
    expect(setScanSwitch(temp.db, accountId, { on: true, consent: again })).toEqual({ account_id: accountId, writes: 1, ...again })
    expect(count()).toBe(1)
  })

  it('an OFF press writes `writes` alone and keeps the consent it was on under — never deletes', () => {
    setScanSwitch(temp.db, accountId, { on: true, consent: CONSENT })
    expect(setScanSwitch(temp.db, accountId, { on: false })).toEqual({ account_id: accountId, writes: 0, ...CONSENT })
    expect(count()).toBe(1)
  })

  it('an OFF press with no row writes nothing at all', () => {
    expect(setScanSwitch(temp.db, accountId, { on: false })).toBeNull()
    expect(count()).toBe(0)
  })

  it('a clock stepped back refuses no press: ON at T, then OFF, then ON at T − 5 s', () => {
    setScanSwitch(temp.db, accountId, { on: true, consent: CONSENT })
    expect(setScanSwitch(temp.db, accountId, { on: false })?.writes).toBe(0)
    const earlier = { ...CONSENT, consented_at: '2026-12-15T08:29:55.000Z' }
    expect(setScanSwitch(temp.db, accountId, { on: true, consent: earlier })).toEqual({ account_id: accountId, writes: 1, ...earlier })
  })

  it('an ON press writes its own account, switched on, whatever else its consent object carries', () => {
    const other = createAccount(temp.db, makeAccount({ name: 'FeneFX' })).id
    const wide = { ...CONSENT, account_id: other, writes: 0 }
    expect(setScanSwitch(temp.db, accountId, { on: true, consent: wide })).toEqual({ account_id: accountId, writes: 1, ...CONSENT })
    expect(listAllScanAccounts(temp.db).map((row) => row.account_id)).toEqual([accountId])
  })

  it('an ON press with a consent the row refuses writes nothing', () => {
    expect(() => setScanSwitch(temp.db, accountId, { on: true, consent: { ...CONSENT, consented_folder: `${FOLDER}\t` } })).toThrow()
    expect(count()).toBe(0)
  })
})
