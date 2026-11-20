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
 * **Migration 0078 on a journal that already exists** (UX-11A2, D-1033): an order's own end and the order a change of
 * conditions replaced, two columns on `executor_orders`, NULL on every row — and `plan_hand_holds`, a plan he placed by
 * hand, held open. Nothing back-filled; no row changed.
 *
 * Red-proofs, each against this file alone, each by taking one rule out of 0078: `executor_replaces_another`, the
 * partial UNIQUE index `uq_executor_orders_replaces`, `hand_hold_released_after_held`, the insert trigger
 * `executor_replaces_same_plan_on_insert`, `executor_expires_at_within_a_day`.
 */
const MIGRATION = '0078_ux11a2.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()

let temp: TempDb
let scratch: string
let journal: Db
let accountId: string
let planId: string
let otherPlanId: string

const insert = (id: string, status: string, extra = ''): void => {
  journal.prepare(
    `INSERT INTO executor_orders (id, account_id, plan_card_id, login, status, refusal, retcode, risk_minor, expires_broker, order_ticket,
       position_ticket, cancel_id, cancel_reason, cancel_refusal, cancel_at, last_ack_n, created_at, updated_at)
     VALUES (@id, @accountId, @planId, 53196379, @status, NULL, 10009, 5200, '2026-11-19T15:58:00',
       ${extra === '' ? 'NULL' : `'ORDER:${extra}'`}, NULL, NULL, NULL, NULL, NULL, 1, '2026-11-19T12:28:00.000Z', '2026-11-19T12:40:00.000Z')`,
  ).run({ id, accountId, planId, status })
}

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0078-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0077.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  defineForEveryNewAccount(journal)
  accountId = createAccount(journal, makeAccount({ name: 'FeneFx-Alpari-Demo', mt5_account_number: 53_196_379 })).id
  planId = insertCardBefore0079(journal, makeCard(accountId, { kind: 'PLAN', body: 'Buy the PDL retest.' })).id
  otherPlanId = insertCardBefore0079(journal, makeCard(accountId, { kind: 'PLAN', body: 'Sell the PDH.' })).id
  // A ledger as 0077 holds it.
  insert('removed1', 'REMOVED', '356967002')
  insert('placed01', 'PLACED', '356967001')
  insert('expired1', 'EXPIRED', '356967003')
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
const set = (id: string, values: Record<string, string | null>): void => {
  const columns = Object.keys(values)
  journal.prepare(`UPDATE executor_orders SET ${columns.map((column) => `${column} = @${column}`).join(', ')} WHERE id = @id`).run({ id, ...values })
}
const hold = (row: { card_id: string; account_id?: string; held_at: string; released_at?: string | null }): void => {
  journal.prepare('INSERT INTO plan_hand_holds (card_id, account_id, held_at, released_at) VALUES (@card_id, @account_id, @held_at, @released_at)')
    .run({ account_id: accountId, released_at: null, ...row })
}

describe('0078 on a journal that already exists', () => {
  it('is the one after 0077', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(all[all.indexOf(MIGRATION) - 1]).toBe('0077_ux11a.sql')
  })

  it('keeps every row exactly and adds the two as NULL — no order’s end guessed', () => {
    const before = orders()
    expect(before).toHaveLength(3)
    apply()
    expect(orders()).toEqual(before.map((row) => ({ ...row, expires_at: null, replaces: null })))
    expect(journal.prepare('SELECT COUNT(*) AS n FROM plan_hand_holds').get()).toEqual({ n: 0 })
  })

  it('an order’s end is a UTC instant after its writing, within a day, its broker time less a whole-minute offset', () => {
    apply()
    // Written 12:28Z; its broker end 15:58 at +2:30 is 13:28Z.
    expect(() => { set('placed01', { expires_at: '2026-11-19T13:28:00.000Z' }) }).not.toThrow()
    expect(() => { set('placed01', { expires_at: '2026-11-19T12:28:00.000Z' }) }).toThrow(/executor_expires_at_within_a_day/)
    expect(() => { set('placed01', { expires_at: '2026-11-20T12:28:01.000Z' }) }).toThrow(/executor_expires_at_within_a_day/)
    expect(() => { set('placed01', { expires_at: '2026-11-19T13:28:30.000Z' }) }).toThrow(/executor_expires_at_is_its_broker_time/)
    expect(() => { set('placed01', { expires_at: '2026-11-20T06:00:00.000Z' }) }).toThrow(/executor_expires_at_is_its_broker_time/) // 14:02 from its broker time
    expect(() => { set('placed01', { expires_at: '2026-11-19T15:58:00' }) }).toThrow(/executor_expires_at_is_utc/)
    expect(() => { set('placed01', { expires_at: '2026-11-19T16:58:00+03:30' }) }).toThrow(/executor_expires_at_is_utc/)
    expect(() => { set('placed01', { expires_at: 'tomorrow Z' }) }).toThrow(/executor_expires_at_is_utc/)
  })

  it('an order replaces another of its own account and plan that exists, never itself, and no order is replaced twice', () => {
    apply()
    expect(() => { set('placed01', { replaces: 'removed1' }) }).not.toThrow()
    expect(() => { set('expired1', { replaces: 'expired1' }) }).toThrow(/executor_replaces_another/)
    expect(() => { set('expired1', { replaces: 'nosuchid' }) }).toThrow(/executor_replaces_same_plan/)
    expect(() => { set('expired1', { replaces: 'removed1' }) }).toThrow(/UNIQUE/)
    // Another plan's order, by an update or an insert (data-integrity-reviewer's M2).
    journal.prepare('UPDATE executor_orders SET plan_card_id = ? WHERE id = ?').run(otherPlanId, 'expired1')
    expect(() => { set('placed01', { replaces: 'expired1' }) }).toThrow(/executor_replaces_same_plan/)
    expect(() => {
      journal.prepare(
        `INSERT INTO executor_orders (id, account_id, plan_card_id, login, status, risk_minor, expires_broker, last_ack_n, created_at, updated_at, replaces)
         VALUES ('sent0002', @accountId, @planId, 53196379, 'SENT', 5200, '2026-11-19T15:58:00', 0, '2026-11-19T12:50:00.000Z', '2026-11-19T12:50:00.000Z', 'expired1')`,
      ).run({ accountId, planId })
    }).toThrow(/executor_replaces_same_plan/)
    // An account's delete takes the pair together — the cascade leaves no order naming one that is gone.
    journal.prepare('DELETE FROM accounts WHERE id = ?').run(accountId)
    expect(orders()).toEqual([])
  })

  it('a hand hold: one per plan, UTC, released never before it was held', () => {
    apply()
    expect(() => { hold({ card_id: planId, held_at: '2026-11-19T09:10:00.000Z' }) }).not.toThrow()
    expect(() => { hold({ card_id: planId, held_at: '2026-11-19T09:12:00.000Z' }) }).toThrow(/UNIQUE|PRIMARY KEY/)
    expect(() => { hold({ card_id: otherPlanId, held_at: '2026-11-19T12:40:00' }) }).toThrow(/hand_hold_held_at_is_utc/)
    expect(() => { hold({ card_id: otherPlanId, held_at: '2026-11-19T09:10:00.000Z', released_at: '2026-11-19 10:00:00' }) }).toThrow(/hand_hold_released_at_is_utc/)
    expect(() => { hold({ card_id: otherPlanId, held_at: '2026-11-19T09:10:00.000Z', released_at: '2026-11-19T09:09:59.000Z' }) }).toThrow(/hand_hold_released_after_held/)
    expect(() => { hold({ card_id: otherPlanId, held_at: '2026-11-19T09:10:00.000Z', released_at: '2026-11-19T09:10:00.000Z' }) }).not.toThrow()
    expect(() => { hold({ card_id: '0'.repeat(36), held_at: '2026-11-19T09:10:00.000Z' }) }).toThrow(/FOREIGN KEY/)
    expect(() => { hold({ card_id: 'short', held_at: '2026-11-19T09:10:00.000Z' }) }).toThrow(/hand_hold_card_is_an_id/)
  })

  it('a hand hold goes with its plan and with its account', () => {
    apply()
    hold({ card_id: planId, held_at: '2026-11-19T09:10:00.000Z' })
    hold({ card_id: otherPlanId, held_at: '2026-11-19T09:10:00.000Z' })
    journal.prepare('DELETE FROM cards WHERE id = ?').run(planId)
    expect(journal.prepare('SELECT card_id FROM plan_hand_holds').all()).toEqual([{ card_id: otherPlanId }])
    journal.prepare('DELETE FROM accounts WHERE id = ?').run(accountId)
    expect(journal.prepare('SELECT COUNT(*) AS n FROM plan_hand_holds').get()).toEqual({ n: 0 })
  })
})
