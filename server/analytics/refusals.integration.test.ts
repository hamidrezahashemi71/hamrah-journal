import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { openDb, type Db } from '../db/connection.ts'
import { writeFolderWhole } from '../export/write-package.ts'
import { createAccount } from '../repository/accounts.ts'
import { NEXT_DAY, seedAnalyticsJournal } from '../test-support/analytics-journal.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { AnalyticsRefused, exportAnalytics, SCHEMA_FILE, type AnalyticsRequest } from './export.ts'

/**
 * **What the exporter will not do** (ANALYTICS-1, D-794): put WORK and SIM in one folder, export a journal holding both,
 * write under the journal's own data folder, or guess a range. Each refusal writes nothing.
 */
let journals: TempDb[]
let readers: Db[]
let root: string

beforeEach(() => {
  journals = []
  readers = []
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-analytics-'))
})
afterEach(() => {
  for (const reader of readers) reader.close()
  for (const journal of journals) journal.cleanup()
  fs.rmSync(root, { recursive: true, force: true })
})

/** A journal of one mode, seeded, and a read-only connection to it — as the CLI opens it. */
function journalOf(type: 'PROP' | 'SIM'): Db {
  const temp = makeTempDb()
  journals.push(temp)
  seedAnalyticsJournal(temp.db, { account_type: type })
  const reader = openDb(temp.dbFile, { readonly: true })
  readers.push(reader)
  return reader
}

const request = (db: Db, overrides: Partial<AnalyticsRequest> = {}): AnalyticsRequest => ({
  db, exportRoot: root, accountId: null, from: null, to: null, today: NEXT_DAY, tempName: 'test', ...overrides,
})

const listing = (): string[] => fs.readdirSync(root, { recursive: true }).map(String).sort()

describe('the analytics exporter refuses', () => {
  it('a SIM export into a folder a WORK export wrote — and the other way round — writing nothing', () => {
    const work = journalOf('PROP')
    const sim = journalOf('SIM')
    expect(exportAnalytics(request(work)).mode).toBe('WORK')
    const before = listing()
    expect(() => exportAnalytics(request(sim))).toThrow(new AnalyticsRefused(`refused: ${path.join(root, `analytics-all-${NEXT_DAY}`)} holds a WORK export, and this is a SIM journal — WORK and SIM never share a folder`))
    expect(listing()).toEqual(before)

    fs.rmSync(path.join(root, `analytics-all-${NEXT_DAY}`), { recursive: true })
    expect(exportAnalytics(request(sim)).mode).toBe('SIM')
    expect(fs.readFileSync(path.join(root, `analytics-all-${NEXT_DAY}`, SCHEMA_FILE), 'utf8')).toBe('schema_version=1\r\nmode=SIM\r\n')
    expect(() => exportAnalytics(request(work))).toThrow('holds a SIM export, and this is a WORK journal')
  })

  it('a folder of the same name that no analytics export wrote', () => {
    fs.mkdirSync(path.join(root, `analytics-all-${NEXT_DAY}`))
    expect(() => exportAnalytics(request(journalOf('PROP')))).toThrow(`is not an analytics export (no ${SCHEMA_FILE} naming its mode)`)
  })

  it('a journal holding both WORK and SIM accounts', () => {
    const temp = makeTempDb()
    journals.push(temp)
    seedAnalyticsJournal(temp.db)
    createAccount(temp.db, makeAccount({ name: 'Replay', account_type: 'SIM' }))
    const reader = openDb(temp.dbFile, { readonly: true })
    readers.push(reader)
    expect(() => exportAnalytics(request(reader))).toThrow('refused: this journal holds 1 SIM and 1 other account(s); WORK and SIM are never exported together')
    expect(listing()).toEqual([])
  })

  it('an export root inside the journal\'s data folder', () => {
    const db = journalOf('PROP')
    expect(() => exportAnalytics(request(db, { exportRoot: path.join(root, 'exports'), protectedRoot: root }))).toThrow('is inside the journal\'s data folder')
    expect(() => exportAnalytics(request(db, { protectedRoot: root }))).toThrow('is inside the journal\'s data folder')
    expect(listing()).toEqual([])
  })

  it('an export root inside his live journal — hamrah-data, named by hamrah-live\\live.json, whichever journal this is (D-973)', () => {
    const db = journalOf('PROP')
    const his = path.join(root, 'hamrah-data')
    expect(() => exportAnalytics(request(db, { exportRoot: path.join(his, 'exports'), protectedRoot: path.join(root, 'scratch-journal'), servedRoots: [his] }))).toThrow('is inside the journal\'s data folder')
    expect(listing()).toEqual([])
  })

  it('a folder name or temp name that could climb out of the export root — before anything is written or removed', () => {
    for (const [name, tempName] of [['..', 'test'], ['a/b', 'test'], ['ok', '..'], ['ok', 'x\\y']] as const) {
      expect(() => { writeFolderWhole(root, name, tempName, () => undefined) }).toThrow('not a file name an export may use')
    }
    expect(listing()).toEqual([])
  })

  it('a half range, a backwards range, a non-day, and an account the journal does not hold', () => {
    const db = journalOf('PROP')
    expect(() => exportAnalytics(request(db, { from: '2026-10-01' }))).toThrow('refused: give both --from and --to, or neither')
    expect(() => exportAnalytics(request(db, { from: '2026-10-13', to: '2026-10-12' }))).toThrow('refused: --from 2026-10-13 is after --to 2026-10-12')
    expect(() => exportAnalytics(request(db, { from: '2026-10-1', to: '2026-10-12' }))).toThrow('refused: 2026-10-1 is not a day (YYYY-MM-DD)')
    expect(() => exportAnalytics(request(db, { accountId: 'no-such-account' }))).toThrow('refused: this journal has no account no-such-account')
    expect(listing()).toEqual([])
  })
})
