import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BackupSchema } from '../../shared/schemas/backup.ts'
import { DEFAULT_GUARD_SETTINGS } from '../../shared/schemas/guard-settings.ts'
import { createAccount } from '../repository/accounts.ts'
import { getGuardSettings, saveDayRules, saveGuardSettings } from '../repository/guard-settings.ts'
import { INSTANT, makeAccount } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **0041 across a backup and a restore** (GREEN-2, D-663, D-664): the moods that end the day and the balance switch
 * ride on the guard row a backup already carries — `end_moods` as the array it is above the table, never its JSON
 * text. A file from before 0041 holds neither, and restores as that migration would have left it.
 */
let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

const NOW = new Date('2026-10-27T10:00:00+03:30')
const RULES = { max_trades_per_day: 2, end_moods: ['CALM' as const, 'GREEDY' as const], balance_intraday: 1 as const }

function journal() {
  const account = createAccount(temp.db, makeAccount())
  saveDayRules(temp.db, account.id, RULES, INSTANT)
  const backUp = () => takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
  const restore = (name: string) => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)
  return { account, backUp, restore }
}

const rulesOf = (accountId: string) => {
  const { max_trades_per_day, end_moods, balance_intraday } = getGuardSettings(temp.db, accountId)
  return { max_trades_per_day, end_moods, balance_intraday }
}

type File = Record<string, unknown> & { account_guard_settings: Record<string, unknown>[] }
const read = (directory: string): File => JSON.parse(fs.readFileSync(path.join(directory, 'journal.json'), 'utf8')) as File

describe('0041 across a restore', () => {
  it('carries the moods as an array, and comes back exactly: a change made after the backup is gone', () => {
    const { account, backUp, restore } = journal()
    const stored = backUp()
    expect(read(stored.directory).account_guard_settings[0]).toMatchObject(RULES)
    saveGuardSettings(temp.db, account.id, DEFAULT_GUARD_SETTINGS, INSTANT)

    restore(stored.name)

    expect(rulesOf(account.id)).toEqual(RULES)
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  it('restores a backup from before 0041 as 0041 would have left it', () => {
    const { account, backUp, restore } = journal()
    const stored = backUp()
    const backup = read(stored.directory)
    const before0041 = {
      ...backup,
      account_guard_settings: backup.account_guard_settings.map((row) => Object.fromEntries(Object.entries(row).filter(([key]) => key !== 'end_moods' && key !== 'balance_intraday'))),
    }
    expect(BackupSchema.safeParse(before0041).success).toBe(true)
    fs.writeFileSync(path.join(stored.directory, 'journal.json'), JSON.stringify(before0041))

    restore(stored.name)

    expect(rulesOf(account.id)).toEqual({ max_trades_per_day: 2, end_moods: ['IMPATIENT', 'GREEDY', 'ANGRY'], balance_intraday: null })
  })

  it('refuses a file with a mood it does not know, a mood twice, or a switch that is no switch', () => {
    const { backUp } = journal()
    const file = read(backUp().directory)
    const withRow = (over: Record<string, unknown>) => ({ ...file, account_guard_settings: file.account_guard_settings.map((row) => ({ ...row, ...over })) })
    expect(BackupSchema.safeParse(withRow({ end_moods: ['FOMO'] })).success).toBe(false)
    expect(BackupSchema.safeParse(withRow({ end_moods: ['GREEDY', 'GREEDY'] })).success).toBe(false)
    expect(BackupSchema.safeParse(withRow({ end_moods: '["GREEDY"]' })).success).toBe(false)
    expect(BackupSchema.safeParse(withRow({ balance_intraday: 2 })).success).toBe(false)
  })
})
