import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { PUSH_UNSENT, type AlertPush } from '../../shared/schemas/alert-push.ts'
import { createAccount, deleteAccount, listAccounts } from '../repository/accounts.ts'
import { listAllAlerts, recordAlert } from '../repository/alert-events.ts'
import {
  listAllPushes, listOpenPushes, listPushesOfDay, markLineSent, markLineUnsent, markPendingUnsent, openPush, queuePushes,
} from '../repository/alert-pushes.ts'
import { INSTANT, makeAccount, testId } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0019 against a journal that already holds alerts** (5L-A-2), and `alert_pushes`' own guarantees held at
 * the table: raw SQL for every CHECK, each named, because a restore inserts rows directly (D-087).
 *
 * Red-proofs, each against this file alone: `markLineSent` taking a line refused by MetaTrader for sent; `queuePushes`
 * re-queuing a sent alert onto a new line; `openPush` replacing a row that exists; `markPendingUnsent` taking a queued
 * alert; `listOpenPushes` forgetting the account — each turned one case below red.
 */
const MIGRATION = '0019_alert_pushes.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()
const LATER = '2026-10-12T12:20:00+03:30'

let temp: TempDb
beforeEach(() => {
  temp = makeTempDb()
})
afterEach(() => {
  temp.cleanup()
})

const refusedBy = (constraint: string): RegExp => new RegExp(`CHECK constraint failed: ${constraint}`)

/** A level-2 alert of a new account, stored; each call fires for another position. */
function alertIn(db: Db, accountId: string = createAccount(db, makeAccount()).id, overrides: Record<string, unknown> = {}): string {
  const id = testId('alert')
  recordAlert(db, {
    id, account_id: accountId, rule: 'R3', level: 2, subject: `POSITION:${id.slice(-6)}`, step: 0, broker_day: '2026-10-12',
    broker_time: '2026-10-12T11:46:38', day: '2026-10-12', occurred_at: '2026-10-12T12:16:38+03:30',
    measured: { symbol: 'XAUUSD', seconds_without_stop: 60 }, ...overrides,
  })
  return id
}
const pending = (alertId: string): AlertPush => ({ alert_id: alertId, state: 'pending', line_id: null, error_code: null, updated_at: INSTANT })
const stateOf = (alertId: string) => listAllPushes(temp.db).find((push) => push.alert_id === alertId)

describe('0019 on a journal that already exists', () => {
  let scratch: string
  let journal: Db
  beforeEach(() => {
    scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0019-'))
    for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
    journal = openDb(path.join(temp.dataRoot, 'at-0018.db'))
    expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  })
  afterEach(() => {
    journal.close()
    fs.rmSync(scratch, { recursive: true, force: true })
  })

  // It was the last until 0020 (5L-B1); `migrate-risk-budget` now holds which is last.
  it('is the one after 0018, and the one before 0020', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(BEFORE.at(-1)).toBe('0018_live_guard.sql')
    expect(all[all.indexOf(MIGRATION) + 1]).toBe('0020_risk_budget.sql')
  })

  /** His journal at 0018: an account with saved thresholds and alerts already fired. 0019 alters no table. */
  it('keeps every account, threshold and alert exactly as it was, and gives no old alert a push', () => {
    const account = createAccount(journal, makeAccount({ name: 'Alpari demo', mt5_account_number: 53_196_379 }))
    // Raw SQL, as the journal at 0018 holds the row: the repository now names 0020's columns too, which are not here yet.
    journal.prepare(
      `INSERT INTO account_guard_settings (account_id, no_stop_seconds, revenge_minutes, max_trades_per_day, allowed_from_minute, allowed_to_minute, drawdown_max_bp, updated_at)
       VALUES (?, 60, 20, NULL, NULL, NULL, 300, ?)`,
    ).run(account.id, INSTANT)
    const settingsOf = (): unknown[] => journal.prepare('SELECT * FROM account_guard_settings ORDER BY account_id').all()
    alertIn(journal, account.id)
    alertIn(journal, account.id, { rule: 'R1', level: 3, subject: '', step: 100, measured: { day_pnl_minor: -20_000 } })
    const before = { accounts: listAccounts(journal), settings: settingsOf(), alerts: listAllAlerts(journal) }
    expect(before.settings).toHaveLength(1)

    fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
    expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])

    expect({ accounts: listAccounts(journal), settings: settingsOf(), alerts: listAllAlerts(journal) }).toEqual(before)
    // An alert fired before the channels existed was never queued: it has no row, and so no "unsent" mark either.
    expect(listAllPushes(journal)).toEqual([])
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })
})

describe('alert_pushes — a push only moves forward', () => {
  it('opens once: a second word on the same alert changes nothing', () => {
    const alert = alertIn(temp.db)
    expect(openPush(temp.db, pending(alert))).toBe(true)
    expect(openPush(temp.db, { ...pending(alert), state: 'unsent', error_code: PUSH_UNSENT.noReader })).toBe(false)
    expect(stateOf(alert)).toEqual(pending(alert))
  })

  it('goes pending → queued → sent, and a sent alert is never queued again', () => {
    const [first, second] = [alertIn(temp.db), alertIn(temp.db)]
    const [line, another] = [testId('line'), testId('line')]
    openPush(temp.db, pending(first))
    openPush(temp.db, pending(second))
    queuePushes(temp.db, [first, second], line, LATER)
    expect(stateOf(first)).toEqual({ alert_id: first, state: 'queued', line_id: line, error_code: null, updated_at: LATER })
    expect(markLineSent(temp.db, line, LATER)).toBe(2)
    queuePushes(temp.db, [first], another, LATER)
    expect(stateOf(first)).toMatchObject({ state: 'sent', line_id: line })
    expect(stateOf(second)).toMatchObject({ state: 'sent', line_id: line })
  })

  it('keeps MetaTrader’s code on a refused line, and a late acknowledgement does not make it sent', () => {
    const alert = alertIn(temp.db)
    const line = testId('line')
    openPush(temp.db, pending(alert))
    queuePushes(temp.db, [alert], line, LATER)
    expect(markLineUnsent(temp.db, line, 4517, LATER)).toBe(1)
    expect(markLineSent(temp.db, line, LATER)).toBe(0)
    expect(stateOf(alert)).toEqual({ alert_id: alert, state: 'unsent', line_id: line, error_code: 4517, updated_at: LATER })
  })

  it('lets a pending alert become unsent, and leaves a queued one to its line', () => {
    const [waiting, onItsWay] = [alertIn(temp.db), alertIn(temp.db)]
    openPush(temp.db, pending(waiting))
    openPush(temp.db, pending(onItsWay))
    queuePushes(temp.db, [onItsWay], testId('line'), LATER)
    expect(markPendingUnsent(temp.db, waiting, PUSH_UNSENT.readerSilent, LATER)).toBe(1)
    expect(markPendingUnsent(temp.db, onItsWay, PUSH_UNSENT.readerSilent, LATER)).toBe(0)
    expect(stateOf(waiting)).toMatchObject({ state: 'unsent', line_id: null, error_code: -2 })
  })

  it('lists what is still open for one account, oldest alert first, and a day’s pushes for the day view', () => {
    const mine = createAccount(temp.db, makeAccount()).id
    const late = alertIn(temp.db, mine, { occurred_at: '2026-10-12T12:30:00+03:30' })
    const early = alertIn(temp.db, mine, { occurred_at: '2026-10-12T12:00:00+03:30' })
    const settled = alertIn(temp.db, mine)
    const tomorrow = alertIn(temp.db, mine, { day: '2026-10-13', occurred_at: '2026-10-13T00:10:00+03:30' })
    const theirs = alertIn(temp.db)
    for (const alert of [late, early, settled, tomorrow, theirs]) openPush(temp.db, pending(alert))
    markPendingUnsent(temp.db, settled, PUSH_UNSENT.noReader, LATER)
    expect(listOpenPushes(temp.db, mine).map((push) => push.alert_id)).toEqual([early, late, tomorrow])
    expect(listPushesOfDay(temp.db, mine, '2026-10-12').map((push) => push.alert_id).sort()).toEqual([late, early, settled].sort())
  })
})

describe('alert_pushes — the table’s own rules', () => {
  const LINE = '0c4d6b1e-9a3d-4f61-8e2a-5b7f0c1e7f20'
  const raw = (values: Record<string, unknown>): void => {
    const row = { ...pending(alertIn(temp.db)), ...values }
    temp.db.prepare('INSERT INTO alert_pushes (alert_id, state, line_id, error_code, updated_at) VALUES (@alert_id, @state, @line_id, @error_code, @updated_at)').run(row)
  }

  it.each([
    ['queued on a line', { state: 'queued', line_id: LINE }],
    ['sent on a line', { state: 'sent', line_id: LINE }],
    ['unsent with MetaTrader’s code, on a line', { state: 'unsent', line_id: LINE, error_code: 4518 }],
    ['unsent with the journal’s reason, never queued', { state: 'unsent', error_code: -3 }],
  ])('takes a push that is %s', (_name, values) => {
    expect(() => { raw(values) }).not.toThrow()
  })

  it.each([
    ['push_state_is_known', { state: 'failed' }],
    ['push_line_id_is_an_id', { state: 'queued', line_id: 'line,7\r\nv1' }],
    ['push_line_id_is_an_id', { state: 'queued', line_id: LINE.toUpperCase() }],
    ['push_error_code_is_a_code', { state: 'unsent', error_code: 0 }],
    ['push_error_code_is_a_code', { state: 'unsent', error_code: -5 }],
    ['push_error_code_is_a_code', { state: 'unsent', error_code: 4517.5 }],
    ['push_error_code_is_a_code', { state: 'unsent', error_code: 'too frequent' }],
    ['push_state_has_its_facts', { state: 'pending', line_id: LINE }],
    ['push_state_has_its_facts', { state: 'pending', error_code: -1 }],
    ['push_state_has_its_facts', { state: 'queued' }],
    ['push_state_has_its_facts', { state: 'sent' }],
    ['push_state_has_its_facts', { state: 'sent', line_id: LINE, error_code: 4515 }],
    ['push_state_has_its_facts', { state: 'unsent', line_id: LINE }],
    ['push_updated_at_is_an_instant', { updated_at: '2026-10-12 12:00:00' }],
  ])('refuses a row by %s', (constraint, values) => {
    expect(() => { raw(values) }).toThrow(refusedBy(constraint))
  })

  it('refuses a second row for one alert, and a row for an alert that does not exist', () => {
    const alert = alertIn(temp.db)
    raw({ alert_id: alert })
    expect(() => { raw({ alert_id: alert }) }).toThrow(/UNIQUE|PRIMARY KEY/)
    expect(() => { raw({ alert_id: testId('ghost') }) }).toThrow(/FOREIGN KEY/)
  })

  it('goes with its alert’s account, and leaves another account’s pushes alone', () => {
    const mine = createAccount(temp.db, makeAccount())
    const kept = alertIn(temp.db)
    openPush(temp.db, pending(alertIn(temp.db, mine.id)))
    openPush(temp.db, pending(kept))
    deleteAccount(temp.db, temp.mediaRoot, mine.id)
    expect(listAllPushes(temp.db).map((push) => push.alert_id)).toEqual([kept])
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })
})
