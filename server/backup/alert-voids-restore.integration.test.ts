import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { AlertEvent, Measured } from '../../shared/schemas/alert-event.ts'
import { BackupSchema } from '../../shared/schemas/backup.ts'
import { createAccount } from '../repository/accounts.ts'
import { listAllAlerts, listAllAlertVoids, recordAlert } from '../repository/alert-events.ts'
import { firstPropBreach } from '../repository/challenge-days.ts'
import { makeAccount, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { exportJournal, takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **A restore never brings a voided alert back into the count** (0072, D-1008). A backup taken before 0072 holds his
 * 2026-11-16 on 53270668 with no void at all: restored, its rows on the false day start are voided again, by the same
 * rule (`voidsOf`) — kept, every one, and the false breach gone. A backup taken after carries its voids, and the void a
 * row already has stands.
 * Red-proof, against this file alone: `putBackGuardRows` without `putBackVoids` — the first two cases red.
 */
let temp: TempDb
beforeEach(() => {
  temp = makeTempDb()
})
afterEach(() => {
  temp.cleanup()
})

const NOW = new Date('2026-11-17T10:00:00+03:30')

/** His day as the guard wrote it, before any void: the false R1 and R30, an R2 after them, and R30's true `ok`. */
function hisDay() {
  const his = createAccount(temp.db, makeAccount({ mt5_account_number: 53_270_668 })).id
  const alertOf = (rule: string, step: number, brokerTime: string, measured: Measured, subject = ''): AlertEvent => {
    const event: AlertEvent = {
      id: testId('alert'), account_id: his, rule, level: 3, subject, step, broker_day: '2026-11-16', broker_time: `2026-11-16T${brokerTime}`,
      day: '2026-11-16', occurred_at: '2026-11-16T18:04:22+03:30', measured,
    }
    recordAlert(temp.db, event)
    return event
  }
  const r1 = alertOf('R1', 100, '16:34:22', { day_pnl_minor: -2_476, limit_minor: 15, balance_at_day_start_minor: 492 })
  const r30 = alertOf('R30', 0, '16:34:22', { state: 'breach', used_minor: 2_476, limit_minor: 25, base_minor: 492 })
  const r2 = alertOf('R2', 0, '17:10:04', { symbol: 'XAUUSD' }, 'POSITION:395400001')
  const ok = alertOf('R30', 1, '16:58:45', { state: 'ok', used_minor: 1_984, limit_minor: 50_000, base_minor: 1_000_000 })
  return { his, voided: [r1.id, r30.id, r2.id].sort(), ok }
}

describe('a restore of his 2026-11-16', () => {
  it('from a backup taken before 0072: the rows on the false start are voided again — all kept, the breach gone', () => {
    const { his, voided } = hisDay()
    const name = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup.name
    restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)
    expect(listAllAlerts(temp.db)).toHaveLength(4)
    expect(listAllAlertVoids(temp.db).map((row) => row.alert_id).sort()).toEqual(voided)
    expect(listAllAlertVoids(temp.db)[0]).toMatchObject({ decision: 'D-1008', voided_at: '2026-11-17T10:00:00+03:30' })
    expect(firstPropBreach(temp.db, his)).toBeNull()
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  it('from a backup taken after: its own voids come back as they were, none doubled', () => {
    hisDay()
    const first = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup.name
    restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, first) // voided again, stamped 10:00
    const later = new Date('2026-11-18T09:00:00+03:30')
    const second = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, later).backup.name
    restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, later, second)
    const voids = listAllAlertVoids(temp.db)
    expect(voids).toHaveLength(3)
    expect(new Set(voids.map((row) => row.voided_at))).toEqual(new Set(['2026-11-17T10:00:00+03:30'])) // the file's own stand
  })

  it('refuses a backup whose void names an alert it does not hold — a damaged file, before anything is touched', () => {
    const { ok } = hisDay()
    const file = exportJournal(temp.db, NOW)
    const absent = testId('alert')
    const damaged = { ...file, alert_voids: [{ alert_id: absent, decision: 'D-1008', reason: 'x', evidence: {}, voided_at: '2026-11-17T10:00:00+03:30' }] }
    expect(BackupSchema.safeParse(damaged).error?.issues.map((issue) => issue.message)).toEqual([`a void names alert ${absent}, which is not in this backup`])
    const twice = { ...file, alert_voids: [1, 2].map(() => ({ alert_id: ok.id, decision: 'D-1008', reason: 'x', evidence: {}, voided_at: '2026-11-17T10:00:00+03:30' })) }
    expect(BackupSchema.safeParse(twice).success).toBe(false)
  })
})
