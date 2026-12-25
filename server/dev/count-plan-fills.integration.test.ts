import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import { createAccount } from '../repository/accounts.ts'
import { createCard } from '../repository/cards.ts'
import { insertExecutorOrder } from '../repository/executor-orders.ts'
import { makeAccount, makeCardOfKind } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openForCount, runCount } from './count-plan-fills.ts'

/**
 * **The owner's read-only count** (UX-9 4a, his Q1; D-1012), on a temp journal: the trades whose position the
 * executor's FILLED answer named for an order of a plan, and that carry no plan — in the same account only — and the
 * orders whose fill the ledger cannot name, so a 0 is never read as proof (data-integrity-reviewer, M6).
 */
let temp: TempDb
let accountId: string
let plan: Card
let lines: string[]

const POSITION = 'POSITION:900000001'
const count = (file: string | undefined = temp.dbFile): number => runCount(file, (line) => { lines.push(line) })
const order = (planId: string, id: string, more: Partial<ExecutorOrder>): ExecutorOrder => insertExecutorOrder(temp.db, {
  id, account_id: accountId, plan_card_id: planId, login: 53_196_379, status: 'FILLED', refusal: null, retcode: 10_009, risk_minor: 1_000,
  expires_broker: '2026-10-06T11:30:00', order_ticket: 'ORDER:900000001', position_ticket: POSITION, cancel_id: null, cancel_reason: null,
  cancel_refusal: null, cancel_retcode: null, cancel_try: null, part: null, part_of: null, doubt: null, settled_by: null, settled_at: null, cancel_at: null, cancel_price: null, cancel_when: null, expiry_kind: null, ended_broker: null, ended_cause: null, expires_at: null, replaces: null, last_ack_n: 2, created_at: '2026-10-06T06:30:00.000Z', updated_at: '2026-10-06T08:00:00.000Z', ...more,
})
const trade = (account: string, more: Partial<Card> = {}): Card => createCard(temp.db, makeCardOfKind(account, CARD_KINDS.TRADE, {
  day: '2026-10-06', occurred_at: '2026-10-06T11:30:00+03:30', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 414_000,
  stop_price_scaled: 413_000, volume_lots_hundredths: 10, mt5_ticket: 'DEAL:800000001', mt5_position_ticket: POSITION, ...more,
}), { by: 'sync' })

beforeEach(() => {
  temp = makeTempDb()
  lines = []
  accountId = createAccount(temp.db, makeAccount({ name: 'FeneFx-Alpari-Demo', mt5_account_number: 53_196_379 })).id
  plan = createCard(temp.db, makeCardOfKind(accountId, CARD_KINDS.PLAN, {
    day: '2026-10-06', occurred_at: '2026-10-06T11:20:00+03:30', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 414_000, stop_price_scaled: 413_000,
  }), { by: 'owner' })
  order(plan.id, 'k3f9x2ab', {})
})
afterEach(() => { temp.cleanup() })

describe('count-plan-fills', () => {
  it('counts 0 when the executor’s fill is recorded from its plan', () => {
    trade(accountId, { from_plan_card_id: plan.id })
    expect(count()).toBe(0)
    expect(lines).toEqual([
      'Executor fills recorded with no plan: 0',
      'Orders of a plan whose fill the ledger cannot name: 0',
      'Read only: nothing was written. Live trades and live plans only — a card in the bin is not counted.',
    ])
  })

  it('counts and names a fill recorded with no plan', () => {
    trade(accountId)
    expect(count()).toBe(0)
    expect(lines[0]).toBe('Executor fills recorded with no plan: 1')
    expect(lines[1]).toBe(`  FeneFx-Alpari-Demo · 2026-10-06 11:30 · ${POSITION} · from plan ${plan.ref ?? ''} written 11:20`)
  })

  it('never counts another account’s trade that holds an equal position number', () => {
    const other = createAccount(temp.db, makeAccount({ name: 'Other broker', mt5_account_number: 7_000_001 })).id
    trade(other, { mt5_ticket: 'DEAL:800000009' })
    expect(count()).toBe(0)
    expect(lines[0]).toBe('Executor fills recorded with no plan: 0')
  })

  it('says how many orders of a plan the ledger cannot name a fill for', () => {
    order(plan.id, 'p0000002', { status: 'PLACED', position_ticket: null, order_ticket: 'ORDER:900000002', last_ack_n: 1 })
    order(plan.id, 'd0000003', { status: 'REFUSED', refusal: 'DUPLICATE_ID', retcode: null, position_ticket: null, order_ticket: null, last_ack_n: 1 })
    // S7's own rule (`outcomeUnknown`): a SEND_FAILED that is not a definite refusal may hide one; a REJECT does not.
    order(plan.id, 's0000004', { status: 'REFUSED', refusal: 'SEND_FAILED', retcode: 10_012, position_ticket: null, order_ticket: null, last_ack_n: 1 })
    order(plan.id, 's0000005', { status: 'REFUSED', refusal: 'SEND_FAILED', retcode: 10_006, position_ticket: null, order_ticket: null, last_ack_n: 1 })
    expect(count()).toBe(0)
    expect(lines.slice(1, 5)).toEqual([
      'Orders of a plan whose fill the ledger cannot name: 3 — any of them may hide a fill this count cannot see',
      '  FeneFx-Alpari-Demo · PLACED, no end answered: 1',
      '  FeneFx-Alpari-Demo · REFUSED DUPLICATE_ID: 1',
      '  FeneFx-Alpari-Demo · REFUSED SEND_FAILED: 1',
    ])
  })

  it('refuses in a sentence: no path, no file, a file that is not a journal', () => {
    expect(count('')).toBe(2)
    expect(count(path.join(temp.dataRoot, 'absent.db'))).toBe(2)
    const text = path.join(temp.dataRoot, 'notes.txt')
    fs.writeFileSync(text, 'not a database')
    expect(count(text)).toBe(2)
    expect(lines).toHaveLength(3)
    expect(lines.every((line) => line.endsWith('Nothing was read.'))).toBe(true)
  })

  it('opens the journal so that no write can be made through it', () => {
    const reader = openForCount(temp.dbFile)
    try {
      expect(() => reader.prepare('DELETE FROM executor_orders').run()).toThrow(/readonly|read-only|query_only/i)
    } finally {
      reader.close()
    }
  })
})
