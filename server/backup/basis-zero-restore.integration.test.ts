import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { AlertEvent, Measured } from '../../shared/schemas/alert-event.ts'
import { createAccount } from '../repository/accounts.ts'
import { listAllAlerts, recordAlert } from '../repository/alert-events.ts'
import { listAllPushes, openPush } from '../repository/alert-pushes.ts'
import { listAllLegs } from '../repository/pyramid-facts.ts'
import { makeAccount, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **A backup taken before 0050 puts back no more than 0050 left** (TERM-1 item 00, D-830, his ruling "restore cleans the
 * same way"). His 2026-10-30 on 53238766 is in every backup of that day; restored after the migration, those rows would
 * be back — the false R30 breach with them. `basisZeroOf` leaves them out, with every push, send and skip of theirs.
 * Red-proof, against this file alone: `putBackGuardRows` without the filter — the first case red.
 */
let temp: TempDb
beforeEach(() => {
  temp = makeTempDb()
})
afterEach(() => {
  temp.cleanup()
})

const NOW = new Date('2026-10-30T19:00:00+03:30')
const AT = '2026-10-30T16:55:03+03:30'

function hisDay() {
  const his = createAccount(temp.db, makeAccount({ mt5_account_number: 53_238_766 })).id
  const alertOf = (rule: string, measured: Measured, subject = ''): AlertEvent => {
    const event: AlertEvent = { id: testId('alert'), account_id: his, rule, level: 2, subject, step: 0, broker_day: '2026-10-30', broker_time: '2026-10-30T15:25:03', day: '2026-10-30', occurred_at: AT, measured }
    recordAlert(temp.db, event)
    return event
  }
  const r30 = alertOf('R30', { state: 'breach', used_minor: 1_117, limit_minor: 0, base_minor: 0 })
  const r15 = alertOf('R15', { budget_minor: 0, balance_at_day_start_minor: 0 })
  const r22 = alertOf('R22', { currency: 'USD', event: 'MNI Chicago Business Barometer', at_broker_unix: 1_793_375_100 })
  for (const alert of [r30, r22]) {
    openPush(temp.db, { alert_id: alert.id, state: 'pending', line_id: null, error_code: null, updated_at: AT })
    temp.db.prepare("INSERT INTO telegram_sends (alert_id, state, attempts, updated_at) VALUES (?, 'sent', 1, ?)").run(alert.id, AT)
  }
  temp.db.prepare("INSERT INTO telegram_skips (alert_id, reason, skipped_at) VALUES (?, 'repeat', ?)").run(r15.id, AT)
  const leg = temp.db.prepare(`INSERT INTO pyramid_legs (account_id, position_id, broker_day, pyramid_id, leg_index, room_before_minor, allowed_risk_minor, risk_minor, broker_time, occurred_at, survive_state)
                               VALUES (?, ?, '2026-10-30', ?, 1, ?, ?, 13984, '2026-10-30T15:25:03', ?, 'yes')`)
  leg.run(his, 395_366_842, 'DEAL:350926328', 0, 0, AT)
  leg.run(his, 395_366_900, 'DEAL:350926400', 50_000, 25_000, AT)
  const name = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup.name
  return { r22, name }
}

describe('a restore of his 2026-10-30, from a backup taken before 0050', () => {
  it('leaves out the rows measured on 0, their pushes, sends and skips, and the leg sized on 0 — and nothing else', () => {
    const { r22, name } = hisDay()
    restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)
    expect(listAllAlerts(temp.db).map((alert) => alert.id)).toEqual([r22.id])
    expect(listAllPushes(temp.db).map((push) => push.alert_id)).toEqual([r22.id])
    expect(temp.db.prepare('SELECT alert_id FROM telegram_sends').all()).toEqual([{ alert_id: r22.id }])
    expect(temp.db.prepare('SELECT alert_id FROM telegram_skips').all()).toEqual([])
    expect(listAllLegs(temp.db).map((leg) => leg.position_id)).toEqual([395_366_900])
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })
})
