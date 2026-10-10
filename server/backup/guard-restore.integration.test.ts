import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { AlertEvent } from '../../shared/schemas/alert-event.ts'
import { BackupSchema } from '../../shared/schemas/backup.ts'
import { DEFAULT_GUARD_SETTINGS } from '../../shared/schemas/guard-settings.ts'
import { createAccount } from '../repository/accounts.ts'
import { listAllAlerts, recordAlert } from '../repository/alert-events.ts'
import { getGuardSettings, listAllGuardSettings, saveGuardSettings } from '../repository/guard-settings.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { exportJournal, takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **The live guard's thresholds and its fired alerts survive a backup and a restore** (migration 0018, 5L-A; the
 * warden's rule: coverage ships with its writer). A restore replaces every account, and both tables cascade with
 * them — left out of `journal.json`, one restore would quietly put his thresholds back to the defaults and erase the
 * record of every alert, which is what the compliance statistics will read.
 */

let temp: TempDb
beforeEach(() => {
  temp = makeTempDb()
})
afterEach(() => {
  temp.cleanup()
})

const NOW = new Date('2026-10-27T10:00:00+03:30')
const AT = '2026-10-12T12:16:38+03:30'
const MINE = { no_stop_seconds: 45, revenge_minutes: null, max_trades_per_day: 4, allowed_from_minute: 540, allowed_to_minute: 1_260, drawdown_max_bp: 250 }

const alertOf = (accountId: string, id: string, overrides: Partial<AlertEvent> = {}): AlertEvent => ({
  id, account_id: accountId, rule: 'R4', level: 2, subject: '385816903', step: 0, broker_day: '2026-10-12',
  broker_time: '2026-10-12T11:46:38', day: '2026-10-12', occurred_at: AT,
  measured: { symbol: 'XAUUSD', risk_minor: 19_050, limit_minor: 10_000 }, ...overrides,
})

function journal() {
  const account = createAccount(temp.db, makeAccount())
  const untouched = createAccount(temp.db, makeAccount())
  saveGuardSettings(temp.db, account.id, MINE, AT)
  const alerts = [
    alertOf(account.id, '5b7f0c1e-9a3d-4f61-8e2a-0c4d6b1e7f20'),
    alertOf(account.id, '7c1e2d3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f', { rule: 'R1', subject: '', step: 50, level: 1, measured: { day_pnl_minor: -10_000 } }),
  ]
  for (const alert of alerts) recordAlert(temp.db, alert)
  const backUp = () => takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup.name
  const restore = (name: string) => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)
  return { account, untouched, alerts, backUp, restore }
}

describe('the live guard across a restore', () => {
  it('is carried by a backup: the saved thresholds and every alert with its figures', () => {
    const { account, alerts } = journal()
    const backup = exportJournal(temp.db, NOW)
    expect(backup.account_guard_settings).toEqual([{ account_id: account.id, ...MINE, updated_at: AT }])
    expect(backup.alert_events).toEqual(alerts)
  })

  it('comes back exactly: what changed after the backup is gone, what was in it is there', () => {
    const { account, untouched, alerts, backUp, restore } = journal()
    const name = backUp()
    saveGuardSettings(temp.db, account.id, { ...MINE, no_stop_seconds: 5 }, AT)
    saveGuardSettings(temp.db, untouched.id, MINE, AT)
    recordAlert(temp.db, alertOf(account.id, '9d2e3f40-5b6c-4d7e-8f90-a1b2c3d4e5f6', { step: 7 }))

    restore(name)

    expect(getGuardSettings(temp.db, account.id)).toEqual(MINE)
    // It had no row when the backup was taken, so it is back on his current rules.
    expect(getGuardSettings(temp.db, untouched.id)).toEqual(DEFAULT_GUARD_SETTINGS)
    expect(listAllGuardSettings(temp.db)).toHaveLength(1)
    expect(listAllAlerts(temp.db)).toEqual(alerts)
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  it('reads a backup written before 0018, which holds neither list', () => {
    journal()
    const { account_guard_settings, alert_events, ...before0018 } = exportJournal(temp.db, NOW)
    expect(account_guard_settings).toHaveLength(1)
    expect(alert_events).toHaveLength(2)
    expect(BackupSchema.safeParse(before0018).success).toBe(true)
  })
})

describe('a damaged backup is refused before anything is touched', () => {
  const issuesOf = (backup: unknown): string[] => {
    const parsed = BackupSchema.safeParse(backup)
    return parsed.success ? [] : parsed.error.issues.map((issue) => issue.message)
  }

  it('names an alert whose account is not in the file, and settings likewise', () => {
    const { account } = journal()
    const backup = exportJournal(temp.db, NOW)
    const orphaned = { ...backup, accounts: backup.accounts.filter((one) => one.id !== account.id) }
    expect(issuesOf(orphaned)).toEqual([
      `a guard settings row belongs to account ${account.id}, which is not in this backup`,
      `alert 5b7f0c1e-9a3d-4f61-8e2a-0c4d6b1e7f20 belongs to account ${account.id}, which is not in this backup`,
      `alert 7c1e2d3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f belongs to account ${account.id}, which is not in this backup`,
    ])
  })

  it('names an alert that is in the file twice — by its id, and by what it fired for', () => {
    const { account, alerts } = journal()
    const backup = exportJournal(temp.db, NOW)
    const [first] = alerts
    if (first === undefined) throw new Error('fixture')
    expect(issuesOf({ ...backup, alert_events: [...alerts, first] })).toEqual([
      `alert ${first.id} is in this backup twice — this backup is damaged`,
      `the alert ${account.id}/2026-10-12/R4/385816903/0 is in this backup twice — this backup is damaged`,
    ])
    const settings = backup.account_guard_settings ?? []
    expect(issuesOf({ ...backup, account_guard_settings: [...settings, ...settings] })).toEqual([
      `the guard settings of account ${account.id} is in this backup twice — this backup is damaged`,
    ])
  })

  it('refuses a figure that is not a whole number', () => {
    const { alerts } = journal()
    const backup = exportJournal(temp.db, NOW)
    const [first] = alerts
    expect(BackupSchema.safeParse({ ...backup, alert_events: [{ ...first, measured: { risk_minor: 190.5 } }] }).success).toBe(false)
  })
})
