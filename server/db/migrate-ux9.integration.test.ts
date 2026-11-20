import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createAccount } from '../repository/accounts.ts'
import { makeAccount, makeCard } from '../test-support/fixtures.ts'
import { insertCardBefore0079 } from '../test-support/cards-before-0079.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { defineForEveryNewAccount, makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0073 on a journal that already exists** (UX-9 item 1, D-1013): one column, `executor_orders.cancel_at`,
 * NULL on every row — a cancel written before it keeps no moment, and nothing is back-filled. The table holds its two
 * rules: a moment only with a cancel, and a UTC instant like every other of the table's.
 *
 * Red-proofs, each against this file alone, each by taking one CHECK out of 0073: `executor_cancel_at_goes_with_a_cancel`,
 * `executor_cancel_at_is_utc`.
 */
const MIGRATION = '0073_ux9.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()

let temp: TempDb
let scratch: string
let journal: Db
let accountId: string
let planId: string

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0073-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0072.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  defineForEveryNewAccount(journal)
  accountId = createAccount(journal, makeAccount({ name: 'FeneFx-Alpari-Demo', mt5_account_number: 53_196_379 })).id
  planId = insertCardBefore0079(journal, makeCard(accountId, { kind: 'PLAN', body: 'Buy the PDL retest.' })).id
  // A plan sent once and cancelled by him, as 0044 holds it: no moment of the cancel.
  journal.prepare(
    `INSERT INTO executor_orders (id, account_id, plan_card_id, login, status, refusal, retcode, risk_minor, expires_broker, order_ticket,
       position_ticket, cancel_id, cancel_reason, cancel_refusal, last_ack_n, created_at, updated_at)
     VALUES ('k3f9x2ab', ?, ?, 53196379, 'REMOVED', NULL, 10009, 5200, '2026-11-16T15:58:00', 'ORDER:356967001', NULL, 'c0ffee01', 'OWNER',
       NULL, 2, '2026-11-16T12:28:00.000Z', '2026-11-16T12:40:00.000Z')`,
  ).run(accountId, planId)
})

afterEach(() => {
  journal.close()
  temp.cleanup()
  fs.rmSync(scratch, { recursive: true, force: true })
})

const apply = (): void => {
  fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
  expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])
}
const orders = (): Record<string, unknown>[] => journal.prepare('SELECT * FROM executor_orders ORDER BY id').all() as Record<string, unknown>[]
const setCancelAt = (id: string, cancelId: string | null, at: string | null): void => {
  journal.prepare('UPDATE executor_orders SET cancel_id = @cancelId, cancel_reason = @reason, cancel_at = @at WHERE id = @id')
    .run({ id, cancelId, reason: cancelId === null ? null : 'OWNER', at })
}

describe('0073 on a journal that already exists', () => {
  it('is the one after 0072', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(all[all.indexOf(MIGRATION) - 1]).toBe('0072_alert_voids.sql')
  })

  it('keeps every row exactly, and adds the cancel’s moment as NULL — never guessed from `updated_at`', () => {
    const before = orders()
    apply()
    expect(orders()).toEqual(before.map((row) => ({ ...row, cancel_at: null })))
  })

  it('takes a moment only with a cancel, and only a UTC instant', () => {
    apply()
    expect(() => { setCancelAt('k3f9x2ab', 'c0ffee01', '2026-11-16T12:30:00.000Z') }).not.toThrow()
    expect(() => { setCancelAt('k3f9x2ab', null, '2026-11-16T12:30:00.000Z') }).toThrow(/executor_cancel_at_goes_with_a_cancel/)
    expect(() => { setCancelAt('k3f9x2ab', 'c0ffee01', '2026-11-16T16:00:00+03:30') }).toThrow(/executor_cancel_at_is_utc/)
    expect(() => { setCancelAt('k3f9x2ab', 'c0ffee01', 'yesterday Z') }).toThrow(/executor_cancel_at_is_utc/)
  })
})
