import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BackupSchema } from '../../shared/schemas/backup.ts'
import { DEFAULT_GUARD_SETTINGS, DEFAULT_PROP_RULES } from '../../shared/schemas/guard-settings.ts'
import { createAccount } from '../repository/accounts.ts'
import { getGuardSettings, saveGuardSettings } from '../repository/guard-settings.ts'
import { INSTANT, makeAccount } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **0042 across a backup and a restore** (PROP-2, D-672): the firm's ceilings and the challenge tracker ride on the
 * guard row a backup already carries. A file from before 0042 holds none of the seven, and restores as that migration
 * would have left it — every ceiling off, PROP-1's limits as they were.
 */
let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

const NOW = new Date('2026-10-27T10:00:00+03:30')
const PROP_1 = { prop_open_risk_max_bp: 200, prop_floating_loss_max_bp: 150, prop_basis: 'equity_now' as const }
const PROP_2 = {
  prop_daily_dd_max_bp: 500, prop_daily_dd_basis: 'balance_sod' as const, prop_total_dd_max_bp: 1_200, prop_total_dd_mode: 'trailing' as const,
  prop_phase: 'funded' as const, prop_target_bp: 800, prop_min_trading_days: 5,
}
const ADDED = Object.keys(PROP_2)

function journal() {
  const account = createAccount(temp.db, makeAccount())
  saveGuardSettings(temp.db, account.id, { ...DEFAULT_GUARD_SETTINGS, ...PROP_1, ...PROP_2 }, INSTANT)
  const backUp = () => takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
  const restore = (name: string) => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)
  return { account, backUp, restore }
}

const propOf = (accountId: string): Record<string, unknown> => {
  const settings = getGuardSettings(temp.db, accountId)
  return Object.fromEntries(Object.keys(DEFAULT_PROP_RULES).map((key) => [key, settings[key as keyof typeof DEFAULT_PROP_RULES]]))
}

describe('0042 across a restore', () => {
  it('comes back exactly: a change made after the backup is gone', () => {
    const { account, backUp, restore } = journal()
    const { name } = backUp()
    saveGuardSettings(temp.db, account.id, DEFAULT_GUARD_SETTINGS, INSTANT)

    restore(name)

    expect(propOf(account.id)).toEqual({ ...DEFAULT_PROP_RULES, ...PROP_1, ...PROP_2 }) // 0046's four at their defaults
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  it('restores a backup from before 0042 as 0042 would have left it, PROP-1’s limits kept', () => {
    const { account, backUp, restore } = journal()
    const stored = backUp()
    const file = path.join(stored.directory, 'journal.json')
    const backup = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown> & { account_guard_settings: Record<string, unknown>[] }
    const before0042 = {
      ...backup,
      account_guard_settings: backup.account_guard_settings.map((row) => Object.fromEntries(Object.entries(row).filter(([key]) => !ADDED.includes(key)))),
    }
    expect(BackupSchema.safeParse(before0042).success).toBe(true)
    fs.writeFileSync(file, JSON.stringify(before0042))

    restore(stored.name)

    expect(propOf(account.id)).toEqual({ ...DEFAULT_PROP_RULES, ...PROP_1 })
  })

  it('refuses a file with a ceiling out of range or a name it does not know', () => {
    journal()
    const { directory } = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
    const file = JSON.parse(fs.readFileSync(path.join(directory, 'journal.json'), 'utf8')) as Record<string, unknown> & { account_guard_settings: Record<string, unknown>[] }
    const withRow = (over: Record<string, unknown>) => ({ ...file, account_guard_settings: file.account_guard_settings.map((row) => ({ ...row, ...over })) })
    for (const over of [{ prop_daily_dd_max_bp: 0 }, { prop_total_dd_max_bp: 12.5 }, { prop_daily_dd_basis: 'equity_now' }, { prop_total_dd_mode: 'peak' }, { prop_phase: '3' }, { prop_min_trading_days: 366 }]) {
      expect(BackupSchema.safeParse(withRow(over)).success).toBe(false)
    }
  })
})
