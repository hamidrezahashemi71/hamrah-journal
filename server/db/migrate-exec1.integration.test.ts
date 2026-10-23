import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { DEFAULT_GUARD_SETTINGS } from '../../shared/schemas/guard-settings.ts'
import { createAccount, listAccounts } from '../repository/accounts.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { INSTANT, makeAccount, makeCard } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0044 against a journal that already has accounts, cards and guard settings in it** (EXEC-1, PLAN-SWEEP,
 * D-695…), and the two new tables' own guarantees held at the table: raw SQL for every CHECK, because a restore
 * inserts rows directly.
 */
const MIGRATION = '0044_exec1.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()
const SETTINGS_ADDED = ['executor_enabled', 'stale_plans'] as const

let temp: TempDb
let scratch: string
let journal: Db

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0044-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0043.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
})

afterEach(() => {
  journal.close()
  temp.cleanup()
  fs.rmSync(scratch, { recursive: true, force: true })
})

const refusedBy = (constraint: string): RegExp => new RegExp(`CHECK constraint failed: ${constraint}`)
const apply = (): void => {
  fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
  expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])
}

describe('0044 on a journal that already exists', () => {
  it('is the one after 0043, and the last', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(BEFORE.at(-1)).toBe('0043_green3.sql')
    expect(all.at(-1)).toBe(MIGRATION)
  })

  it('keeps every account, card and settings row exactly, and adds two empty tables', () => {
    const account = createAccount(journal, makeAccount({ name: 'FeneFX', account_type: 'PROP', mt5_account_number: 96_440 }))
    journal.prepare('INSERT INTO account_guard_settings (account_id, updated_at) VALUES (?, ?)').run(account.id, INSTANT)
    const cards = (): unknown[] => journal.prepare('SELECT * FROM cards ORDER BY id').all()
    const settings = (): Record<string, unknown>[] => journal.prepare('SELECT * FROM account_guard_settings').all() as Record<string, unknown>[]
    const beforeCards = cards()
    const beforeSettings = settings()
    const accounts = listAccounts(journal)

    apply()

    expect(cards()).toEqual(beforeCards)
    expect(listAccounts(journal)).toEqual(accounts)
    expect(settings()).toEqual(beforeSettings.map((row) => ({ ...row, executor_enabled: 0, stale_plans: 'ASK' })))
    for (const table of ['executor_orders', 'plan_sweeps']) expect(journal.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()).toEqual({ n: 0 })
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })

  /** One default, two places: the SQL's DEFAULT and `DEFAULT_GUARD_SETTINGS` must say the same thing — OFF, ASK. */
  it('gives an existing settings row exactly what an account with no row is guarded by', () => {
    const saved = createAccount(journal, makeAccount())
    journal.prepare('INSERT INTO account_guard_settings (account_id, updated_at) VALUES (?, ?)').run(saved.id, INSTANT)
    apply()
    const row = journal.prepare(`SELECT ${SETTINGS_ADDED.join(', ')} FROM account_guard_settings WHERE account_id = ?`).get(saved.id)
    expect(row).toEqual(Object.fromEntries(SETTINGS_ADDED.map((key) => [key, DEFAULT_GUARD_SETTINGS[key]])))
    expect(DEFAULT_GUARD_SETTINGS.executor_enabled).toBe(0)
  })
})

describe('executor_orders, at the table', () => {
  let accountId: string
  let planId: string
  beforeEach(() => {
    accountId = createAccount(temp.db, makeAccount({ mt5_account_number: 96_440 })).id
    planId = createCard(temp.db, makeCard(accountId, { kind: 'PLAN' }), BY_OWNER).id
  })
  let serial = 0
  const order = (more: Record<string, unknown> = {}) => () => {
    serial += 1
    const row = {
      id: `k3f9x${String(serial).padStart(3, '0')}`, account_id: accountId, plan_card_id: planId, login: 96_440, status: 'SENT',
      refusal: null, retcode: null, risk_minor: 9_550, expires_broker: '2026-10-22T12:52:00', order_ticket: null, position_ticket: null,
      cancel_id: null, cancel_reason: null, cancel_refusal: null, last_ack_n: 0, created_at: '2026-10-22T08:22:04.000Z',
      updated_at: '2026-10-22T08:22:04.000Z', ...more,
    }
    const columns = Object.keys(row)
    temp.db.prepare(`INSERT INTO executor_orders (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run(row)
  }

  it('takes a well-formed row, every status, and the tickets in their namespaces', () => {
    expect(order()).not.toThrow()
    for (const status of ['WOULD_PLACE', 'PLACED', 'REMOVED', 'EXPIRED', 'FILLED']) expect(order({ status })).not.toThrow()
    expect(order({ status: 'REFUSED', refusal: 'TOO_CLOSE', retcode: 10_015 })).not.toThrow()
    expect(order({ status: 'FILLED', order_ticket: 'ORDER:385816903', position_ticket: 'POSITION:385816903', last_ack_n: 3 })).not.toThrow()
  })

  it('refuses an id that is not eight base-36 characters', () => {
    for (const id of ['K3F9X200', 'k3f9x2', 'k3f9x2-0', 'k3f9x2001']) expect(order({ id })).toThrow(refusedBy('executor_id_is_base36'))
  })

  it('refuses an unknown status or refusal, and a refusal without REFUSED or REFUSED without one', () => {
    expect(order({ status: 'PENDING' })).toThrow(refusedBy('executor_status_is_known'))
    expect(order({ status: 'REFUSED', refusal: 'NOPE' })).toThrow(refusedBy('executor_refusal_is_known'))
    expect(order({ status: 'REFUSED' })).toThrow(refusedBy('executor_refusal_goes_with_refused'))
    expect(order({ status: 'PLACED', refusal: 'TOO_CLOSE' })).toThrow(refusedBy('executor_refusal_goes_with_refused'))
  })

  it('refuses money that is not integer minor units, a non-broker expiry, and tickets outside their namespace', () => {
    expect(order({ risk_minor: 95.5 })).toThrow(refusedBy('executor_risk_is_minor_units'))
    expect(order({ risk_minor: -1 })).toThrow(refusedBy('executor_risk_is_minor_units'))
    expect(order({ expires_broker: '2026-10-22T12:52:00+03:00' })).toThrow(refusedBy('executor_expiry_is_broker_wall_time'))
    expect(order({ order_ticket: 'POSITION:1' })).toThrow(refusedBy('executor_order_is_an_order'))
    expect(order({ order_ticket: 'ORDER:12a' })).toThrow(refusedBy('executor_order_is_an_order'))
    expect(order({ position_ticket: 'ORDER:1' })).toThrow(refusedBy('executor_position_is_a_position'))
    expect(order({ login: 0 })).toThrow(refusedBy('executor_login_is_a_login'))
  })

  it('takes a cancel only with both its id and its reason, and its refusal only with a cancel', () => {
    expect(order({ cancel_id: 'c0ffee00', cancel_reason: 'GATE_R29' })).not.toThrow()
    expect(order({ cancel_id: 'c0ffee01', cancel_reason: 'OWNER', cancel_refusal: 'BAD_TOKEN' })).not.toThrow()
    expect(order({ cancel_id: 'c0ffee02' })).toThrow(refusedBy('executor_cancel_is_both_or_neither'))
    expect(order({ cancel_reason: 'OWNER' })).toThrow(refusedBy('executor_cancel_is_both_or_neither'))
    expect(order({ cancel_id: 'c0ffee03', cancel_reason: 'GREEDY' })).toThrow(refusedBy('executor_cancel_reason_is_known'))
    expect(order({ cancel_refusal: 'BAD_TOKEN' })).toThrow(refusedBy('executor_cancel_refusal_needs_a_cancel'))
    expect(order({ cancel_id: 'c0ffee04', cancel_reason: 'OWNER', cancel_refusal: 'TOO_CLOSE' })).toThrow(refusedBy('executor_cancel_refusal_is_known'))
  })

  it('goes with its account, and refuses a plan that is not a card', () => {
    expect(order()).not.toThrow()
    expect(order({ plan_card_id: '00000000-0000-4000-8000-000000000000' })).toThrow(/FOREIGN KEY/)
    temp.db.prepare('DELETE FROM accounts WHERE id = ?').run(accountId)
    expect(temp.db.prepare('SELECT COUNT(*) AS n FROM executor_orders').get()).toEqual({ n: 0 })
  })
})

describe('plan_sweeps and the two settings, at the table', () => {
  let accountId: string
  let planId: string
  beforeEach(() => {
    accountId = createAccount(temp.db, makeAccount()).id
    planId = createCard(temp.db, makeCard(accountId, { kind: 'PLAN' }), BY_OWNER).id
  })
  const sweep = (more: Record<string, unknown> = {}) => () =>
    temp.db.prepare('INSERT INTO plan_sweeps (card_id, account_id, broker_day, choice, actor, at) VALUES (@card_id, @account_id, @broker_day, @choice, @actor, @at)')
      .run({ card_id: planId, account_id: accountId, broker_day: '2026-10-22', choice: 'WITHDRAWN', actor: 'owner', at: '2026-10-22T05:00:00.000Z', ...more })
  const setting = (column: string, value: unknown) => () =>
    temp.db.prepare(`INSERT INTO account_guard_settings (account_id, ${column}, updated_at) VALUES (?, ?, ?)`).run(createAccount(temp.db, makeAccount()).id, value, INSTANT)

  it('takes one decision per plan and day, and a second day’s again', () => {
    expect(sweep({ choice: 'KEPT' })).not.toThrow()
    expect(sweep({ choice: 'MISSED' })).toThrow(/UNIQUE|PRIMARY KEY/)
    expect(sweep({ broker_day: '2026-10-23', actor: 'system' })).not.toThrow()
  })

  it('refuses an unknown choice or actor, a day that is not a day, and an instant that is not UTC', () => {
    expect(sweep({ choice: 'DELETED' })).toThrow(refusedBy('plan_sweep_choice_is_known'))
    expect(sweep({ actor: 'sync' })).toThrow(refusedBy('plan_sweep_actor_is_known'))
    expect(sweep({ broker_day: '22-10-2026' })).toThrow(refusedBy('plan_sweep_day_is_a_day'))
    expect(sweep({ at: '2026-10-22T08:30:00+03:30' })).toThrow(refusedBy('plan_sweep_at_is_utc'))
  })

  it('goes with its plan’s account', () => {
    expect(sweep()).not.toThrow()
    temp.db.prepare('DELETE FROM accounts WHERE id = ?').run(accountId)
    expect(temp.db.prepare('SELECT COUNT(*) AS n FROM plan_sweeps').get()).toEqual({ n: 0 })
  })

  it('takes the switch as 0 or 1 and the sweep’s three modes, nothing else', () => {
    expect(setting('executor_enabled', 1)).not.toThrow()
    for (const value of [2, -1, null]) expect(setting('executor_enabled', value)).toThrow(/executor_enabled_is_a_switch|NOT NULL/)
    for (const value of ['ASK', 'AUTO_WITHDRAW', 'AUTO_MISSED']) expect(setting('stale_plans', value)).not.toThrow()
    expect(setting('stale_plans', 'NEVER')).toThrow(refusedBy('stale_plans_is_known'))
  })
})
