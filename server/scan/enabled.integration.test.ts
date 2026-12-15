import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { setAccountArchived } from '../repository/accounts.ts'
import { setScanSwitch } from '../repository/scan-accounts.ts'
import { LOGIN, makeExportRoot, seedScanAccount, turnOn } from '../test-support/scan-look.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { sameFolder, scanEnabledFor, writableAccount } from './enabled.ts'

/**
 * **Rule 1 in one place** (SCAN-1 commit 4, D-1194; the modules spec §3 rules 1 and 7): written only when his switch is on,
 * under the CURRENT line's consent, to the folder that line named — the folder as it is now. And only for a live account
 * bound to the login, never the simulator's.
 */
let temp: TempDb
let exportRoot: ReturnType<typeof makeExportRoot>
beforeEach(() => {
  temp = makeTempDb()
  exportRoot = makeExportRoot()
})
afterEach(() => {
  temp.cleanup()
  exportRoot.cleanup()
})

describe('scanEnabledFor', () => {
  it('is on only with the switch on, the current version, and the folder now the one consented to', () => {
    const account = seedScanAccount(temp.db)
    expect(scanEnabledFor(temp.db, account.id, exportRoot.folder)).toBe(false) // no row: never turned on
    turnOn(temp.db, account.id, exportRoot.folder)
    expect(scanEnabledFor(temp.db, account.id, exportRoot.folder)).toBe(true)
    expect(scanEnabledFor(temp.db, account.id, null)).toBe(false) // the folder is refused now
    expect(scanEnabledFor(temp.db, account.id, path.join(exportRoot.root, 'moved'))).toBe(false)
    turnOn(temp.db, account.id, exportRoot.folder, 2) // a consent to another line's version
    expect(scanEnabledFor(temp.db, account.id, exportRoot.folder)).toBe(false)
    turnOn(temp.db, account.id, exportRoot.folder)
    setScanSwitch(temp.db, account.id, { on: false })
    expect(scanEnabledFor(temp.db, account.id, exportRoot.folder)).toBe(false)
  })

  it('compares folders resolved, and without case where the file system has none', () => {
    expect(sameFolder('C:\\Forex Trading\\journal-exports\\scan', 'c:\\forex trading\\journal-exports\\scan\\', 'win32')).toBe(process.platform === 'win32')
    expect(sameFolder('/a/b/scan', '/a/B/scan', 'linux')).toBe(false)
  })
})

describe('writableAccount', () => {
  it('is the live account bound to the login — never an archived one, another login’s, or the simulator’s', () => {
    const account = seedScanAccount(temp.db)
    expect(writableAccount(temp.db, account.id, LOGIN)?.id).toBe(account.id)
    expect(writableAccount(temp.db, account.id, LOGIN + 1)).toBeNull()
    setAccountArchived(temp.db, account.id, '2026-12-09T10:00:00.000Z')
    expect(writableAccount(temp.db, account.id, LOGIN)).toBeNull()
    const practice = seedScanAccount(temp.db, { name: 'practice', account_type: 'SIM' }, 77_000_001)
    expect(writableAccount(temp.db, practice.id, 77_000_001)).toBeNull()
  })
})
