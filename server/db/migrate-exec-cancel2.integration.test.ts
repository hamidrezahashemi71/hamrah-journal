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
 * **Migration 0085 on a journal that already exists** (EXEC-CANCEL-2, D-1100): one column, `executor_orders.cancel_try`,
 * NULL on every row — no row moved, nothing back-filled. The table holds its rule: a try from 2 to 4, an integer, only on
 * the journal's own cancel, with its id and its moment. The column's INTEGER affinity stores '2' and 2.0 as the integer 2
 * (the stored type is asserted, never "refused" — data-integrity-reviewer's minor 1 on the plan).
 *
 * Red-proofed against this file alone: the ceiling raised to 5; the clause `cancel_reason <> 'OWNER'` taken out.
 */
const MIGRATION = '0085_exec_cancel2.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()

let temp: TempDb
let scratch: string
let journal: Db

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0085-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0084.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  defineForEveryNewAccount(journal)
  const accountId = createAccount(journal, makeAccount({ name: 'Alpari-Demo', mt5_account_number: 53_270_668 })).id
  const planId = createCard(journal, makeCard(accountId, { kind: 'PLAN', body: 'Sell the 12:09 shadow signal.' }), BY_OWNER).id
  const insert = journal.prepare(
    `INSERT INTO executor_orders (id, account_id, plan_card_id, login, status, refusal, retcode, risk_minor, expires_broker, order_ticket,
       position_ticket, cancel_id, cancel_reason, cancel_refusal, cancel_retcode, cancel_at, last_ack_n, created_at, updated_at)
     VALUES (@id, @account, @plan, 53270668, @status, NULL, NULL, 5200, '2026-11-23T11:53:56', @ticket, NULL, @cancelId, @reason, @refusal, @retcode, @cancelAt, @n,
       '2026-11-23T08:53:57.000Z', '2026-11-23T08:56:21.000Z')`,
  )
  // His refused cancel of 2026-11-23 (OWNER, 10031); a journal cancel carried out; a journal cancel refused, placed; one
  // from before 0073 with no moment; an order with no cancel.
  insert.run({ id: 'cceprjhf', account: accountId, plan: planId, status: 'PLACED', ticket: 'ORDER:405048097', cancelId: 'dis3h3h1', reason: 'OWNER', refusal: 'SEND_FAILED', retcode: 10_031, cancelAt: '2026-11-23T08:56:14.441Z', n: 1 })
  insert.run({ id: 'gone0001', account: accountId, plan: planId, status: 'REMOVED', ticket: 'ORDER:401922363', cancelId: 'r1gate01', reason: 'GATE_R1', refusal: null, retcode: null, cancelAt: '2026-11-16T14:34:27.000Z', n: 2 })
  insert.run({ id: 'jrnl0001', account: accountId, plan: planId, status: 'PLACED', ticket: 'ORDER:405048098', cancelId: 'pc000001', reason: 'PLAN_CLOSED', refusal: 'SEND_FAILED', retcode: 10_031, cancelAt: '2026-11-23T09:00:00.000Z', n: 1 })
  insert.run({ id: 'old00001', account: accountId, plan: planId, status: 'REMOVED', ticket: 'ORDER:356967001', cancelId: 'c0ffee01', reason: 'PLAN_CLOSED', refusal: null, retcode: null, cancelAt: null, n: 2 })
  insert.run({ id: 'plain001', account: accountId, plan: planId, status: 'EXPIRED', ticket: 'ORDER:356967002', cancelId: null, reason: null, refusal: null, retcode: null, cancelAt: null, n: 2 })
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
const stored = (id: string): { value: unknown; type: string } =>
  journal.prepare('SELECT cancel_try AS value, typeof(cancel_try) AS type FROM executor_orders WHERE id = ?').get(id) as { value: unknown; type: string }
const RULE = /executor_cancel_try_is_the_journals_retry/

describe('0085 on a journal that already exists', () => {
  it('is the one after 0084', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(all[all.indexOf(MIGRATION) - 1]).toBe('0084_desk_notify1.sql')
  })

  it('keeps every row exactly, and adds the try as NULL on each — nothing back-filled', () => {
    const before = orders()
    apply()
    expect(orders()).toEqual(before.map((row) => ({ ...row, cancel_try: null })))
  })

  it('takes 2 to 4 on the journal’s own cancel, as the integer — \'2\' and 2.0 land as 2', () => {
    apply()
    for (const value of [2, 3, 4]) {
      set('jrnl0001', { cancel_try: value })
      expect(stored('jrnl0001')).toEqual({ value, type: 'integer' })
    }
    set('jrnl0001', { cancel_try: '2' })
    expect(stored('jrnl0001')).toEqual({ value: 2, type: 'integer' })
    set('jrnl0001', { cancel_try: 2.0 })
    expect(stored('jrnl0001')).toEqual({ value: 2, type: 'integer' })
    set('gone0001', { cancel_try: 4 }) // an ended order keeps its last try
    expect(() => { set('jrnl0001', { cancel_try: null }) }).not.toThrow()
  })

  it('refuses 1, 5, 2.5 and a text that is no integer', () => {
    apply()
    for (const value of [1, 0, 5, -2, 2.5, '2.5', 'abc']) expect(() => { set('jrnl0001', { cancel_try: value }) }).toThrow(RULE)
  })

  it('refuses a try on his own cancel, with no cancel, with no moment — and a moment or a reason taken from under a try', () => {
    apply()
    expect(() => { set('cceprjhf', { cancel_try: 2 }) }).toThrow(RULE) // OWNER
    expect(() => { set('plain001', { cancel_try: 2 }) }).toThrow(RULE) // no cancel
    expect(() => { set('old00001', { cancel_try: 2 }) }).toThrow(RULE) // before 0073: no moment
    set('jrnl0001', { cancel_try: 3 })
    expect(() => { set('jrnl0001', { cancel_at: null }) }).toThrow(RULE)
    expect(() => { set('jrnl0001', { cancel_reason: 'OWNER' }) }).toThrow(RULE)
  })
})
