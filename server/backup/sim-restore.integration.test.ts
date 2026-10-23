import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createAccount, listAccounts } from '../repository/accounts.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { takeBackup } from './export.ts'
import { BackupRefused } from './refusal.ts'
import { restoreBackup } from './restore.ts'

/**
 * **A backup goes back only into the journal its accounts belong in** (SIM-D7, D-737): his journal refuses one holding
 * a simulator's account, the simulator one holding his — each before anything is touched.
 */
let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

const NOW = new Date('2026-10-27T10:00:00+03:30')
const backUp = (): string => takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup.name

describe('a restore across the two journals', () => {
  it('his journal refuses a backup holding a SIM account, and changes nothing', () => {
    createAccount(temp.db, makeAccount({ name: 'Practice', account_type: 'SIM' }))
    const name = backUp()
    temp.db.prepare("DELETE FROM accounts WHERE account_type = 'SIM'").run()
    const work = createAccount(temp.db, makeAccount({ name: 'FeneFX', account_type: 'PROP' }))
    expect(() => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)).toThrow(BackupRefused)
    expect(() => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)).toThrow(/simulator's account Practice \(SIM\).*\(SIM-D7\)/)
    expect(listAccounts(temp.db)).toEqual([work])
  })

  it('the simulator refuses a backup holding his own accounts', () => {
    createAccount(temp.db, makeAccount({ name: 'FeneFX', account_type: 'PROP' }))
    const name = backUp()
    expect(() => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name, 'SIM')).toThrow(/his own account FeneFX \(PROP\)/)
  })

  it('each takes back its own', () => {
    const work = createAccount(temp.db, makeAccount({ name: 'FeneFX', account_type: 'PROP' }))
    const name = backUp()
    restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)
    expect(listAccounts(temp.db)).toEqual([work])
  })
})
