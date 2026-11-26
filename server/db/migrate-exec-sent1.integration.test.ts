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
 * **Migration 0086 on a journal that already exists** (EXEC-SENT-1, D-1102): three columns on `executor_orders`, NULL on
 * every row — no row moved, nothing back-filled, his two 10031 rows of 2026-11-24 untouched (scope-warden's condition 8)
 * — two triggers on the ledger, and `executor_settlements` with three of its own. Every CHECK is tried clause by clause,
 * each trigger with a case it lets through and one it refuses (scope-warden; data-integrity-reviewer's probes on the DDL).
 *
 * Not red-proofable, said: `refusal IS doubt` written `=` — on a REFUSED row `refusal` is never NULL (0044's
 * `executor_refusal_goes_with_refused`, which SQLite reports first), so the two spellings refuse the same rows.
 * Red-proofed against this file alone: the found branch's `order_ticket IS NOT NULL` taken out; the trigger
 * `executor_settlements_are_never_replaced` taken out; the lone-delete trigger's WHEN taken out (the cascade went red).
 */
const MIGRATION = '0086_exec_sent1.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()

let temp: TempDb
let scratch: string
let journal: Db
let accountId: string

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0086-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0085.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  defineForEveryNewAccount(journal)
  accountId = createAccount(journal, makeAccount({ name: 'Alpari-Demo', mt5_account_number: 53_270_668 })).id
  const planId = createCard(journal, makeCard(accountId, { kind: 'PLAN', body: 'Buy the 13:05 limit.' }), BY_OWNER).id
  const insert = journal.prepare(
    `INSERT INTO executor_orders (id, account_id, plan_card_id, login, status, refusal, retcode, risk_minor, expires_broker, order_ticket,
       position_ticket, ended_broker, last_ack_n, created_at, updated_at)
     VALUES (@id, @account, @plan, 53270668, @status, @refusal, @retcode, 5200, '2026-11-24T13:57:00', @ticket, @position, @ended, @n,
       @created, @updated)`,
  )
  const row = { account: accountId, plan: planId, refusal: null, retcode: null, ticket: null, position: null, ended: null, n: 1 }
  // His two «معلوم نیست» sends of 2026-11-24, as the EA answered them (§1.2): REFUSED SEND_FAILED 10031, «order 0».
  insert.run({ ...row, id: 'umb3jene', status: 'REFUSED', refusal: 'SEND_FAILED', retcode: 10_031, ended: '2026-11-24T13:01:45', created: '2026-11-24T11:00:55.000Z', updated: '2026-11-24T11:01:45.000Z' })
  insert.run({ ...row, id: 'wrns80gb', status: 'REFUSED', refusal: 'SEND_FAILED', retcode: 10_031, ended: '2026-11-24T13:06:21', created: '2026-11-24T11:05:14.000Z', updated: '2026-11-24T11:06:21.000Z' })
  insert.run({ ...row, id: 'dupl0001', status: 'REFUSED', refusal: 'DUPLICATE_ID', ended: '2026-11-24T13:10:00', created: '2026-11-24T11:09:00.000Z', updated: '2026-11-24T11:10:00.000Z' })
  insert.run({ ...row, id: 'nosl0001', status: 'REFUSED', refusal: 'NO_SL', ended: '2026-11-24T13:12:00', created: '2026-11-24T11:11:00.000Z', updated: '2026-11-24T11:12:00.000Z' })
  insert.run({ ...row, id: 'fill0001', status: 'FILLED', retcode: 10_009, ticket: 'ORDER:405700001', position: 'POSITION:405700001', ended: '2026-11-24T12:00:00', n: 2, created: '2026-11-24T09:58:00.000Z', updated: '2026-11-24T10:00:00.000Z' })
  insert.run({ ...row, id: 'plcd0001', status: 'PLACED', retcode: 10_009, ticket: 'ORDER:405700002', created: '2026-11-24T11:20:00.000Z', updated: '2026-11-24T11:20:01.000Z' })
  insert.run({ ...row, id: 'sent0001', status: 'SENT', n: 0, created: '2026-11-24T11:30:00.000Z', updated: '2026-11-24T11:30:00.000Z' })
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
const AT = '2026-11-24T11:08:00.000Z'
const LATER = '2026-11-24T11:15:00.000Z' // after every row was written
const NOT_PLACED = { doubt: 'SEND_FAILED', settled_by: 'JOURNAL', settled_at: AT }
const FOUND_PLACED = { status: 'PLACED', refusal: null, order_ticket: 'ORDER:405771851', ended_broker: null, doubt: 'SEND_FAILED', settled_by: 'OWNER', settled_at: AT }

describe('0086 on a journal that already exists', () => {
  it('is the one after 0085', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(all[all.indexOf(MIGRATION) - 1]).toBe('0085_exec_cancel2.sql')
  })

  it('keeps every row exactly — his two 10031 rows too — and adds the three columns as NULL; nothing back-filled', () => {
    const before = orders()
    apply()
    expect(orders()).toEqual(before.map((row) => ({ ...row, doubt: null, settled_by: null, settled_at: null })))
    expect(journal.prepare('SELECT COUNT(*) AS n FROM executor_settlements').get()).toEqual({ n: 0 })
  })

  it('adds the ledger’s two triggers and the decisions’ three, and no other', () => {
    const triggers = (): string[] => (journal.prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' ORDER BY name").all() as { name: string }[]).map((row) => row.name)
    const before = triggers()
    apply()
    expect(triggers().filter((name) => !before.includes(name))).toEqual([
      'executor_doubt_is_kept', 'executor_found_is_never_a_doubt_again', 'executor_settlements_are_never_replaced',
      'executor_settlements_are_never_rewritten', 'executor_settlements_go_only_with_their_order',
    ])
  })
})

describe('the three columns (executor_doubt_is_an_unclear_answer, …_settled_by_goes_with_a_doubt, …_settled_at_is_utc_with_its_decision)', () => {
  beforeEach(apply)

  it('take every shape a settlement leaves: not placed, found PLACED / FILLED / EXPIRED / REMOVED, a DUPLICATE_ID too', () => {
    set('wrns80gb', NOT_PLACED)
    set('umb3jene', FOUND_PLACED)
    set('umb3jene', { status: 'FILLED', position_ticket: 'POSITION:405769028', ended_broker: '2026-11-24T13:02:52' })
    set('umb3jene', { status: 'EXPIRED', position_ticket: null })
    set('umb3jene', { status: 'REMOVED' })
    set('dupl0001', { doubt: 'DUPLICATE_ID', settled_by: 'OWNER', settled_at: LATER })
    expect(journal.prepare("SELECT id, doubt, settled_by FROM executor_orders WHERE doubt IS NOT NULL ORDER BY id").all()).toEqual([
      { id: 'dupl0001', doubt: 'DUPLICATE_ID', settled_by: 'OWNER' },
      { id: 'umb3jene', doubt: 'SEND_FAILED', settled_by: 'OWNER' },
      { id: 'wrns80gb', doubt: 'SEND_FAILED', settled_by: 'JOURNAL' },
    ])
  })

  it('refuse a doubt that is no unclear answer, or that is not the row’s own refusal', () => {
    const RULE = /executor_doubt_is_an_unclear_answer/
    expect(() => { set('nosl0001', { doubt: 'NO_SL', settled_by: 'OWNER', settled_at: AT }) }).toThrow(RULE)
    expect(() => { set('wrns80gb', { doubt: 'DUPLICATE_ID', settled_by: 'OWNER', settled_at: AT }) }).toThrow(RULE)
    expect(() => { set('sent0001', { doubt: 'SEND_FAILED', settled_by: 'OWNER', settled_at: AT }) }).toThrow(RULE)
  })

  it('refuse a found row that keeps its refusal or names no order', () => {
    const RULE = /executor_doubt_is_an_unclear_answer|executor_refusal_goes_with_refused/
    expect(() => { set('umb3jene', { ...FOUND_PLACED, order_ticket: null }) }).toThrow(/executor_doubt_is_an_unclear_answer/)
    expect(() => { set('umb3jene', { ...FOUND_PLACED, refusal: 'SEND_FAILED' }) }).toThrow(RULE)
    expect(() => { set('umb3jene', { ...FOUND_PLACED, status: 'WOULD_PLACE' }) }).toThrow(/executor_doubt_is_an_unclear_answer/)
  })

  it('keep a doubt and its decider together, and the decider one of two', () => {
    const RULE = /executor_settled_by_goes_with_a_doubt/
    expect(() => { set('wrns80gb', { doubt: 'SEND_FAILED' }) }).toThrow(RULE)
    expect(() => { set('wrns80gb', { settled_by: 'JOURNAL' }) }).toThrow(RULE)
    expect(() => { set('wrns80gb', { ...NOT_PLACED, settled_by: 'HIM' }) }).toThrow(RULE)
  })

  it('keep the decision’s moment with its decider, UTC with Z, never before the order was written', () => {
    const RULE = /executor_settled_at_is_utc_with_its_decision/
    expect(() => { set('wrns80gb', { ...NOT_PLACED, settled_at: null }) }).toThrow(RULE)
    for (const settled_at of ['2026-11-24T14:38:00+03:30', '2026-11-24 11:08:00Z', 'soon', '2026-11-24T11:05:13.999Z', 42]) {
      expect(() => { set('wrns80gb', { ...NOT_PLACED, settled_at }) }, String(settled_at)).toThrow(RULE)
    }
  })
})

describe('the ledger’s two triggers', () => {
  beforeEach(apply)

  it('executor_doubt_is_kept: a settled doubt keeps its doubt and a decider — a new decider and moment are its overturn', () => {
    set('wrns80gb', NOT_PLACED)
    expect(() => { set('wrns80gb', { settled_by: 'OWNER', settled_at: '2026-11-24T11:09:00.000Z' }) }).not.toThrow()
    expect(() => { set('wrns80gb', { doubt: null, settled_by: null, settled_at: null }) }).toThrow(/a settled doubt keeps its doubt/)
    set('dupl0001', { doubt: 'DUPLICATE_ID', settled_by: 'OWNER', settled_at: LATER })
    expect(() => { set('dupl0001', { status: 'PLACED', refusal: null, order_ticket: 'ORDER:9', ended_broker: null, doubt: 'SEND_FAILED' }) }).toThrow(/a settled doubt keeps its doubt/)
  })

  it('executor_found_is_never_a_doubt_again: not placed may be found, found never becomes REFUSED again', () => {
    set('wrns80gb', NOT_PLACED)
    expect(() => { set('wrns80gb', { status: 'PLACED', refusal: null, order_ticket: 'ORDER:405771851', ended_broker: null }) }).not.toThrow()
    expect(() => { set('wrns80gb', { status: 'REFUSED', refusal: 'SEND_FAILED', order_ticket: null }) }).toThrow(/never a doubt again/)
    // An order with no doubt is untouched by it: the EA's own REFUSED answers as before.
    expect(() => { set('plcd0001', { status: 'REFUSED', refusal: 'SEND_FAILED', order_ticket: null }) }).not.toThrow()
  })
})

describe('executor_settlements', () => {
  beforeEach(apply)

  const decision = (more: Record<string, unknown> = {}): Record<string, unknown> => ({
    order_id: 'wrns80gb', seq: 1, decided_by: 'JOURNAL', verdict: 'NOT_PLACED', order_ticket: null, position_ticket: null, ended_broker: null,
    decided_at: AT, read_at: '2026-11-24T11:07:30.000Z', prior_status: 'REFUSED', prior_refusal: 'SEND_FAILED', prior_retcode: 10_031,
    prior_ended_broker: '2026-11-24T13:06:21', ...more,
  })
  const COLUMNS = Object.keys(decision())
  const insert = (more: Record<string, unknown> = {}, verb = 'INSERT'): void => {
    journal.prepare(`${verb} INTO executor_settlements (${COLUMNS.join(', ')}) VALUES (${COLUMNS.map((column) => `@${column}`).join(', ')})`).run(decision(more))
  }
  const count = (): unknown => journal.prepare('SELECT COUNT(*) AS n FROM executor_settlements').get()

  it('take every legitimate decision: not placed, found by either, an overturn, an adopted order’s end', () => {
    insert()
    insert({ seq: 2, verdict: 'PLACED', order_ticket: 'ORDER:405771851', decided_at: '2026-11-24T11:09:00.000Z', read_at: '2026-11-24T11:08:55.000Z' })
    insert({ seq: 3, verdict: 'EXPIRED', order_ticket: 'ORDER:405771851', ended_broker: '2026-11-24T13:57:00', prior_status: 'PLACED', prior_refusal: null, prior_ended_broker: null, decided_at: '2026-11-24T12:00:00.000Z', read_at: '2026-11-24T11:59:58.000Z' })
    insert({ order_id: 'umb3jene', decided_by: 'OWNER', verdict: 'FILLED', order_ticket: 'ORDER:405769028', position_ticket: 'POSITION:405769028', ended_broker: '2026-11-24T13:02:52', read_at: null })
    expect(count()).toEqual({ n: 4 })
  })

  it('refuse each clause of executor_settlement_shape', () => {
    const SHAPE = /executor_settlement_shape/
    const cases: Record<string, unknown>[] = [
      { order_ticket: 'ORDER:405771851' }, // not placed names no order
      { verdict: 'PLACED' }, // found names its order
      { verdict: 'FILLED', order_ticket: 'ORDER:1', ended_broker: '2026-11-24T13:02:52' }, // a fill names its position
      { verdict: 'PLACED', order_ticket: 'ORDER:1', position_ticket: 'POSITION:1' }, // nothing else does
      { verdict: 'EXPIRED', order_ticket: 'ORDER:1' }, // an end names its moment
      { verdict: 'PLACED', order_ticket: 'ORDER:1', ended_broker: '2026-11-24T13:02:52' }, // and only an end
      { read_at: null }, // the journal names its read
      { prior_refusal: null }, // a doubt's refusal, kept
      { prior_status: 'PLACED' }, // …and an adopted order has none — then it only ends
      { prior_status: 'PLACED', prior_refusal: null }, // an adopted order only ends
      { prior_status: 'PLACED', prior_refusal: null, verdict: 'EXPIRED', order_ticket: 'ORDER:1', ended_broker: '2026-11-24T13:57:00', decided_by: 'OWNER' }, // his word on a doubt only
    ]
    for (const change of cases) expect(() => { insert(change) }, JSON.stringify(change)).toThrow(SHAPE)
  })

  it('refuse a ticket, position, time or number that is not one', () => {
    expect(() => { insert({ verdict: 'PLACED', order_ticket: 'ORDER:0' }) }).toThrow(/executor_settlement_ticket_is_an_order/)
    expect(() => { insert({ verdict: 'FILLED', order_ticket: 'ORDER:1', position_ticket: 'POSITION:1a', ended_broker: '2026-11-24T13:02:52' }) }).toThrow(/executor_settlement_position_is_a_position/)
    expect(() => { insert({ verdict: 'EXPIRED', order_ticket: 'ORDER:1', ended_broker: '2026-11-24 13:57' }) }).toThrow(/executor_settlement_end_is_broker_wall_time/)
    expect(() => { insert({ decided_at: '2026-11-24T14:38:00+03:30' }) }).toThrow(/executor_settlement_at_is_utc/)
    expect(() => { insert({ read_at: '2026-11-24T11:08:00.001Z' }) }).toThrow(/executor_settlement_read_is_utc/) // after the decision
    expect(() => { insert({ seq: 0 }) }).toThrow(/executor_settlement_seq_counts/)
    expect(() => { insert({ seq: 1.5 }) }).toThrow(/executor_settlement_seq_counts/)
    expect(() => { insert({ decided_by: 'HIM' }) }).toThrow(/executor_settlement_by_is_known/)
    expect(() => { insert({ prior_status: 'SENT' }) }).toThrow(/executor_settlement_prior_status/)
    expect(() => { insert({ prior_refusal: 'NO_SL' }) }).toThrow(/executor_settlement_prior_refusal/)
    expect(() => { insert({ prior_retcode: 10_031.5 }) }).toThrow(/executor_settlement_prior_retcode/)
    expect(() => { insert({ order_id: 'nosuch01' }) }).toThrow(/FOREIGN KEY/)
  })

  it('are never rewritten, never replaced, never taken alone (N2; data-integrity-reviewer’s minor 1 on the DDL)', () => {
    insert()
    expect(() => journal.prepare("UPDATE executor_settlements SET decided_by = 'OWNER'").run()).toThrow(/a decision is kept as it was made/)
    expect(() => { insert({ decided_by: 'OWNER', read_at: null }) }).toThrow(/a decision is never replaced/)
    expect(() => { insert({ decided_by: 'OWNER', read_at: null }, 'INSERT OR REPLACE') }).toThrow(/a decision is never replaced/)
    expect(() => journal.prepare('DELETE FROM executor_settlements').run()).toThrow(/a decision goes only with its order/)
    expect(journal.prepare('SELECT decided_by FROM executor_settlements').all()).toEqual([{ decided_by: 'JOURNAL' }])
    insert({ seq: 2, verdict: 'PLACED', order_ticket: 'ORDER:405771851', decided_at: '2026-11-24T11:09:00.000Z' })
    expect(count()).toEqual({ n: 2 })
  })

  it('go with their order’s account, by cascade — the only way they go', () => {
    insert()
    insert({ order_id: 'umb3jene', decided_by: 'OWNER', read_at: null, prior_ended_broker: '2026-11-24T13:01:45' })
    journal.prepare('DELETE FROM accounts WHERE id = ?').run(accountId)
    expect(count()).toEqual({ n: 0 })
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })
})
