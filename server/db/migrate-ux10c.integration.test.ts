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
 * **Migration 0074 on a journal that already exists** (UX-10C, D-1016): five columns on `executor_orders`, NULL on every
 * row — his price level and its side, how the time is kept, and each end's moment and cause. Nothing is back-filled:
 * an end before 0074 has no recorded moment. The table holds every rule the ledger's schema holds.
 *
 * Red-proofs, each against this file alone, each by taking one CHECK out of 0074:
 * `executor_cancel_price_and_when_together`, `executor_ended_only_at_an_end`, `executor_ended_cause_is_a_price_removal`.
 */
const MIGRATION = '0074_ux10c.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()
const NEW_COLUMNS = { cancel_price: null, cancel_when: null, expiry_kind: null, ended_broker: null, ended_cause: null }

let temp: TempDb
let scratch: string
let journal: Db

const insert = (id: string, accountId: string, planId: string, status: string, extra = ''): void => {
  journal.prepare(
    `INSERT INTO executor_orders (id, account_id, plan_card_id, login, status, refusal, retcode, risk_minor, expires_broker, order_ticket,
       position_ticket, cancel_id, cancel_reason, cancel_refusal, cancel_at, last_ack_n, created_at, updated_at)
     VALUES (@id, @accountId, @planId, 53196379, @status, ${status === 'REFUSED' ? "'TOO_CLOSE'" : 'NULL'}, 10009, 5200, '2026-11-16T15:58:00',
       ${extra === '' ? 'NULL' : `'ORDER:${extra}'`}, ${status === 'FILLED' ? `'POSITION:${extra}'` : 'NULL'}, NULL, NULL, NULL, NULL, 1,
       '2026-11-16T12:28:00.000Z', '2026-11-16T12:40:00.000Z')`,
  ).run({ id, accountId, planId, status })
}

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0074-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0073.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  defineForEveryNewAccount(journal)
  const accountId = createAccount(journal, makeAccount({ name: 'FeneFx-Alpari-Demo', mt5_account_number: 53_196_379 })).id
  const planId = insertCardBefore0079(journal, makeCard(accountId, { kind: 'PLAN', body: 'Buy the PDL retest.' })).id
  // A ledger as 0073 holds it: one row in each state an order can be in.
  insert('placed01', accountId, planId, 'PLACED', '356967001')
  insert('sent0001', accountId, planId, 'SENT')
  insert('removed1', accountId, planId, 'REMOVED', '356967002')
  insert('expired1', accountId, planId, 'EXPIRED', '356967003')
  insert('filled01', accountId, planId, 'FILLED', '356967004')
  insert('refused1', accountId, planId, 'REFUSED')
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
const set = (id: string, values: Record<string, string | number | null>): void => {
  const columns = Object.keys(values)
  journal.prepare(`UPDATE executor_orders SET ${columns.map((column) => `${column} = @${column}`).join(', ')} WHERE id = @id`).run({ id, ...values })
}

describe('0074 on a journal that already exists', () => {
  it('is the one after 0073', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(all[all.indexOf(MIGRATION) - 1]).toBe('0073_ux9.sql')
  })

  it('keeps every row exactly, in every state, and adds the five as NULL — no end’s moment guessed', () => {
    const before = orders()
    expect(before).toHaveLength(6)
    apply()
    expect(orders()).toEqual(before.map((row) => ({ ...row, ...NEW_COLUMNS })))
  })

  it('a price cancel is a level above zero at its digits, with its side — both or neither', () => {
    apply()
    expect(() => { set('placed01', { cancel_price: '4101.20', cancel_when: 'GE' }) }).not.toThrow()
    expect(() => { set('sent0001', { cancel_price: '44080', cancel_when: 'LE' }) }).not.toThrow()
    for (const bad of ['4101.', '.5', '4101.2.0', '-4101', '0.00', '0', '4101,20', '4,101']) {
      expect(() => { set('placed01', { cancel_price: bad, cancel_when: 'GE' }) }, bad).toThrow(/executor_cancel_price_is_a_decimal/)
    }
    // A number handed to the TEXT column lands as its text (SQLite's affinity) — still one of the protocol's decimals.
    set('placed01', { cancel_price: 4101.2, cancel_when: 'GE' })
    expect(journal.prepare("SELECT cancel_price, typeof(cancel_price) AS type FROM executor_orders WHERE id = 'placed01'").get()).toEqual({ cancel_price: '4101.2', type: 'text' })
    expect(() => { set('placed01', { cancel_price: '4101.20', cancel_when: 'EQ' }) }).toThrow(/executor_cancel_when_is_known/)
    expect(() => { set('placed01', { cancel_price: '4101.20', cancel_when: null }) }).toThrow(/executor_cancel_price_and_when_together/)
    expect(() => { set('expired1', { cancel_price: null, cancel_when: 'GE' }) }).toThrow(/executor_cancel_price_and_when_together/)
  })

  it('knows the three ways a time is kept, and nothing else', () => {
    apply()
    for (const kind of ['SPECIFIED', 'DAY', 'GTC', null]) expect(() => { set('placed01', { expiry_kind: kind }) }).not.toThrow()
    expect(() => { set('placed01', { expiry_kind: 'BROKER' }) }).toThrow(/executor_expiry_kind_is_known/)
  })

  it('an end’s moment is the broker’s wall clock, and never on a live order', () => {
    apply()
    for (const id of ['removed1', 'expired1', 'filled01', 'refused1']) expect(() => { set(id, { ended_broker: '2026-11-16T15:58:00' }) }).not.toThrow()
    expect(() => { set('expired1', { ended_broker: '2026-11-16T15:58:00Z' }) }).toThrow(/executor_ended_is_broker_wall_time/)
    expect(() => { set('expired1', { ended_broker: '2026-11-16 15:58:00' }) }).toThrow(/executor_ended_is_broker_wall_time/)
    expect(() => { set('placed01', { ended_broker: '2026-11-16T15:58:00' }) }).toThrow(/executor_ended_only_at_an_end/)
    expect(() => { set('sent0001', { ended_broker: '2026-11-16T15:58:00' }) }).toThrow(/executor_ended_only_at_an_end/)
  })

  it('PRICE is the cause only of a REMOVED order that had a level, with its moment', () => {
    apply()
    set('removed1', { cancel_price: '4101.20', cancel_when: 'GE', ended_broker: '2026-11-16T12:31:07' })
    expect(() => { set('removed1', { ended_cause: 'PRICE' }) }).not.toThrow()
    expect(() => { set('removed1', { ended_cause: 'TIME' }) }).toThrow(/executor_ended_cause_is_a_price_removal/)
    set('expired1', { cancel_price: '4101.20', cancel_when: 'GE', ended_broker: '2026-11-16T15:58:00' })
    expect(() => { set('expired1', { ended_cause: 'PRICE' }) }).toThrow(/executor_ended_cause_is_a_price_removal/)
    set('refused1', { ended_broker: '2026-11-16T12:28:01' })
    expect(() => { set('refused1', { ended_cause: 'PRICE' }) }).toThrow(/executor_ended_cause_is_a_price_removal/) // no level
    set('filled01', { cancel_price: '4101.20', cancel_when: 'GE' })
    journal.prepare("UPDATE executor_orders SET status = 'REMOVED', position_ticket = NULL WHERE id = 'filled01'").run()
    expect(() => { set('filled01', { ended_cause: 'PRICE' }) }).toThrow(/executor_ended_cause_is_a_price_removal/) // no moment
  })
})
