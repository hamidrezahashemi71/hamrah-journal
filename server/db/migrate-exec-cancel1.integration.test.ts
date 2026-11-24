import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createAccount } from '../repository/accounts.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { makeAccount, makeCard } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { defineForEveryNewAccount, makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0083 on a journal that already exists** (EXEC-CANCEL-1, D-1088): one column, `executor_orders.cancel_retcode`,
 * NULL on every row — a refusal read before it keeps no code, and nothing is back-filled. The table holds its rule: a code
 * only with a SEND_FAILED refusal of the row's cancel, an integer from 1 to 2147483647 — and **never with no refusal at
 * all**, nor on a row with no cancel, nor left behind when the refusal alone is cleared (data-integrity-reviewer's BLOCKER on
 * the draft: `cancel_refusal = 'SEND_FAILED'` is NULL with no refusal, and a NULL CHECK passes; 0083 says `IS`).
 *
 * Red-proofed against this file alone: `IS` written `=` (the three NULL cases pass); the range taken out.
 */
const MIGRATION = '0083_exec_cancel1.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()

let temp: TempDb
let scratch: string
let journal: Db

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0083-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0082.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  defineForEveryNewAccount(journal)
  const accountId = createAccount(journal, makeAccount({ name: 'Alpari-Demo', mt5_account_number: 53_270_668 })).id
  const planId = createCard(journal, makeCard(accountId, { kind: 'PLAN', body: 'Sell the 12:09 shadow signal.' }), BY_OWNER).id
  const insert = journal.prepare(
    `INSERT INTO executor_orders (id, account_id, plan_card_id, login, status, refusal, retcode, risk_minor, expires_broker, order_ticket,
       position_ticket, cancel_id, cancel_reason, cancel_refusal, cancel_at, last_ack_n, created_at, updated_at)
     VALUES (@id, @account, @plan, 53270668, @status, NULL, NULL, 5200, '2026-11-23T11:53:56', @ticket, NULL, @cancelId, @reason, @refusal, @cancelAt, @n,
       '2026-11-23T08:53:57.000Z', '2026-11-23T08:56:21.000Z')`,
  )
  // His case of 2026-11-23: placed, cancelled by him at 12:26, refused SEND_FAILED — its code (10031) dropped, as 0044 kept it.
  insert.run({ id: 'cceprjhf', account: accountId, plan: planId, status: 'PLACED', ticket: 'ORDER:405048097', cancelId: 'dis3h3h1', reason: 'OWNER', refusal: 'SEND_FAILED', cancelAt: '2026-11-23T08:56:14.441Z', n: 1 })
  // A cancel from before 0073, with no moment; and an order with no cancel.
  insert.run({ id: 'old00001', account: accountId, plan: planId, status: 'REMOVED', ticket: 'ORDER:356967001', cancelId: 'c0ffee01', reason: 'OWNER', refusal: null, cancelAt: null, n: 2 })
  insert.run({ id: 'plain001', account: accountId, plan: planId, status: 'EXPIRED', ticket: 'ORDER:356967002', cancelId: null, reason: null, refusal: null, cancelAt: null, n: 2 })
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
const set = (id: string, values: Record<string, unknown>): void => {
  const columns = Object.keys(values).map((column) => `${column} = @${column}`).join(', ')
  journal.prepare(`UPDATE executor_orders SET ${columns} WHERE id = @id`).run({ ...values, id })
}
const RULE = /executor_cancel_retcode_explains_a_send_failure/

describe('0083 on a journal that already exists', () => {
  it('is the one after 0082', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(all[all.indexOf(MIGRATION) - 1]).toBe('0082_lesson_tags.sql')
  })

  it('keeps every row exactly, and adds the code as NULL — his refusal of 2026-11-23 keeps none: its code was never kept', () => {
    const before = orders()
    apply()
    expect(orders()).toEqual(before.map((row) => ({ ...row, cancel_retcode: null })))
  })

  it('takes a code with a SEND_FAILED refusal of the row’s cancel, and clears with it', () => {
    apply()
    expect(() => { set('cceprjhf', { cancel_retcode: 10_031 }) }).not.toThrow()
    expect(() => { set('cceprjhf', { cancel_retcode: 1 }) }).not.toThrow()
    expect(() => { set('cceprjhf', { cancel_retcode: 2_147_483_647 }) }).not.toThrow()
    expect(() => { set('cceprjhf', { cancel_refusal: null, cancel_retcode: null }) }).not.toThrow()
  })

  it('refuses a code beside another refusal, out of range, or not an integer', () => {
    apply()
    expect(() => { set('cceprjhf', { cancel_refusal: 'STALE', cancel_retcode: 10_031 }) }).toThrow(RULE)
    for (const code of [0, -10_031, 2_147_483_648, 1.5, 'abc']) expect(() => { set('cceprjhf', { cancel_retcode: code }) }).toThrow(RULE)
  })

  it('refuses a code with no refusal, on a row with no cancel, and one left behind when the refusal alone is cleared', () => {
    apply()
    expect(() => { set('old00001', { cancel_retcode: 10_031 }) }).toThrow(RULE) // a cancel, never refused
    expect(() => { set('plain001', { cancel_retcode: 10_031 }) }).toThrow(RULE) // no cancel at all
    set('cceprjhf', { cancel_retcode: 10_031 })
    expect(() => { set('cceprjhf', { cancel_refusal: null }) }).toThrow(RULE)
  })
})
