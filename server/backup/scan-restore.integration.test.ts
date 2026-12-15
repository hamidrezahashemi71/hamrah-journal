import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BackupSchema } from '../../shared/schemas/backup.ts'
import { createAccount } from '../repository/accounts.ts'
import { listAllScanAccounts, setScanSwitch } from '../repository/scan-accounts.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { exportJournal, takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **0093's switches across a backup and a restore** (SCAN-1, D-1192): each account's switch comes back as it stood — one
 * on, one turned off with the consent it was on under, one never turned on (no row) — and a file from before 0093 restores
 * with every account off, nothing back-filled. The pre-flight (`scanIssues`, and each row's schema) refuses, before anything
 * is touched, an account twice, a switch of an account not in the file, and a row the table would refuse.
 *
 * Red-proof, against this file alone: `scanIssues` skipped in `BackupSchema`.
 */
let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

const NOW = new Date('2026-12-15T12:00:00+03:30')
const CONSENT = { consent_version: 1, consented_at: '2026-12-15T08:30:00.000Z', consented_folder: 'C:\\Forex Trading\\journal-exports\\scan' } as const

function journal() {
  const alpari = createAccount(temp.db, makeAccount({ name: 'Alpari-Demo', mt5_account_number: 53_270_668 }))
  const fene = createAccount(temp.db, makeAccount({ name: 'FeneFX', mt5_account_number: 96_440 }))
  createAccount(temp.db, makeAccount({ name: 'Never-On', mt5_account_number: 12_345 }))
  setScanSwitch(temp.db, alpari.id, { on: true, consent: CONSENT })
  setScanSwitch(temp.db, fene.id, { on: true, consent: { ...CONSENT, consented_at: '2026-12-14T08:00:00Z', consented_folder: 'D:\\ژورنال\\scan' } })
  setScanSwitch(temp.db, fene.id, { on: false })
  const backUp = () => takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
  const restore = (name: string) => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)
  return { alpari, fene, backUp, restore }
}

describe('0093 across a restore', () => {
  it('comes back as it stood — one on, one off keeping its consent, one never on — ordered by account', () => {
    const { alpari, backUp, restore } = journal()
    const listed = listAllScanAccounts(temp.db)
    expect(listed.map((row) => row.writes).sort()).toEqual([0, 1])
    const { name } = backUp()
    setScanSwitch(temp.db, alpari.id, { on: false })
    restore(name)
    expect(listAllScanAccounts(temp.db)).toEqual(listed)
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  it('restores a file from before 0093 with every account off — nothing back-filled', () => {
    const { backUp, restore } = journal()
    const stored = backUp()
    const file = path.join(stored.directory, 'journal.json')
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as { scan_accounts?: unknown }
    expect(parsed.scan_accounts).toHaveLength(2)
    delete parsed.scan_accounts
    fs.writeFileSync(file, JSON.stringify(parsed))
    restore(stored.name)
    expect(listAllScanAccounts(temp.db)).toEqual([])
  })

  it('refuses an account twice, or a switch of an account not in the file — and touches nothing', () => {
    const { backUp, restore } = journal()
    const backup = exportJournal(temp.db, NOW)
    const [row, other] = backup.scan_accounts ?? []
    if (row === undefined || other === undefined) throw new Error('the journal above holds two')
    expect(BackupSchema.safeParse(backup).success).toBe(true)
    expect(BackupSchema.safeParse({ ...backup, scan_accounts: [row, other, { ...other, writes: 1 }] }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...backup, scan_accounts: [row, { ...other, account_id: '00000000-0000-4000-8000-999999999999' }] }).success).toBe(false)

    const stored = backUp()
    const file = path.join(stored.directory, 'journal.json')
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as { scan_accounts: unknown[] }
    fs.writeFileSync(file, JSON.stringify({ ...parsed, scan_accounts: [...parsed.scan_accounts, parsed.scan_accounts[0]] }))
    const before = listAllScanAccounts(temp.db)
    expect(() => restore(stored.name)).toThrow()
    expect(listAllScanAccounts(temp.db)).toEqual(before)
  })

  it('refuses a row the table would refuse — judged by its schema', () => {
    journal()
    const backup = exportJournal(temp.db, NOW)
    const [row, ...others] = backup.scan_accounts ?? []
    if (row === undefined) throw new Error('the journal above holds two')
    const refused = (patch: Record<string, unknown>): boolean => !BackupSchema.safeParse({ ...backup, scan_accounts: [{ ...row, ...patch }, ...others] }).success
    expect(refused({ writes: 2 })).toBe(true)
    expect(refused({ consent_version: 0 })).toBe(true)
    expect(refused({ consented_at: '2026-12-15T08:30:00.1Z' })).toBe(true)
    expect(refused({ consented_folder: 'C:\\a\tb' })).toBe(true)
    expect(refused({ extra: 1 })).toBe(true)
    expect(refused({ consented_at: '2026-12-15T08:30:00Z' })).toBe(false)
  })
})
