import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import { makeAccount, makeCardOfKind } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createAccount } from './accounts.ts'
import { BY_OWNER } from './card-revisions.ts'
import { createCard } from './cards.ts'
import { insertExecutorOrder } from './executor-orders.ts'
import { listExecutorTicketedPlans, listOrderPairs } from './executor-parts.ts'

/**
 * **What the ledger lends the day sync for a two-target send** (PLAN-PARTS-2, D-1240): the plan once per half's ticket, of its
 * newest placed send only. What the sync makes of it — both #trades linked — is `auto-record.integration.test.ts`.
 *
 * Red-proof, this file alone: one ticket a plan (the `LIMIT 1` it had).
 */
const LOGIN = 96_441
let temp: TempDb
let accountId: string
beforeEach(() => {
  temp = makeTempDb()
  accountId = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN })).id
})
afterEach(() => { temp.cleanup() })

const aPlan = () => createCard(temp.db, makeCardOfKind(accountId, CARD_KINDS.PLAN), BY_OWNER)
const order = (planId: string, id: string, minute: number, more: Partial<ExecutorOrder> = {}): ExecutorOrder => insertExecutorOrder(temp.db, {
  id, account_id: accountId, plan_card_id: planId, login: LOGIN, status: 'EXPIRED', refusal: null, retcode: null, risk_minor: 1_000,
  expires_broker: '2026-10-06T11:30:00', order_ticket: null, position_ticket: null, cancel_id: null, cancel_reason: null, cancel_refusal: null, cancel_retcode: null, cancel_try: null, part: null, part_of: null, doubt: null, settled_by: null, settled_at: null, cancel_at: null,
  cancel_price: null, cancel_when: null, expiry_kind: null, ended_broker: null, ended_cause: null, expires_at: null, replaces: null,
  last_ack_n: 1, created_at: `2026-10-06T06:${String(minute).padStart(2, '0')}:00.000Z`, updated_at: '2026-10-06T07:00:00.000Z', ...more,
})
const lent = () => listExecutorTicketedPlans(temp.db, accountId).map((plan) => [plan.id, plan.mt5_ticket])

describe('the pairs of a login', () => {
  it('every two-target send of this account on this login, its orders’ numbers as far as they are known — and no other’s', () => {
    const plan = aPlan()
    order(plan.id, 'a0000000', 5, { order_ticket: 'ORDER:70' })
    order(plan.id, 'a0000001', 10, { order_ticket: 'ORDER:71', part: 1 })
    order(plan.id, 'a0000002', 10, { status: 'SENT', part: 2, part_of: 'a0000001' })
    order(plan.id, 'b0000001', 20, { login: LOGIN + 1, order_ticket: 'ORDER:71', part: 1 })
    order(plan.id, 'b0000002', 20, { login: LOGIN + 1, order_ticket: 'ORDER:72', part: 2, part_of: 'b0000001' })
    expect(listOrderPairs(temp.db, accountId, LOGIN)).toEqual([{ first: { id: 'a0000001', order_ticket: 'ORDER:71' }, second: { id: 'a0000002', order_ticket: null } }])
    expect(listOrderPairs(temp.db, createAccount(temp.db, makeAccount({ name: 'another' })).id, LOGIN)).toEqual([])
  })
})

describe('the tickets a plan is lent', () => {
  it('both halves’, the plan’s own card otherwise as it is', () => {
    const plan = aPlan()
    order(plan.id, 'a0000001', 10, { status: 'FILLED', order_ticket: 'ORDER:71', part: 1 })
    order(plan.id, 'a0000002', 10, { status: 'PLACED', order_ticket: 'ORDER:72', part: 2, part_of: 'a0000001' })
    expect(lent()).toEqual([[plan.id, 'ORDER:71'], [plan.id, 'ORDER:72']])
    expect(listExecutorTicketedPlans(temp.db, accountId)[1]).toEqual({ ...plan, mt5_ticket: 'ORDER:72' })
  })

  it('the one half’s MetaTrader took, whichever it is', () => {
    const [first, second] = [aPlan(), aPlan()]
    order(first.id, 'a0000001', 10, { order_ticket: 'ORDER:71', part: 1 })
    order(first.id, 'a0000002', 10, { status: 'REFUSED', refusal: 'MAX_PENDINGS', part: 2, part_of: 'a0000001' })
    order(second.id, 'b0000001', 10, { status: 'REFUSED', refusal: 'MAX_PENDINGS', part: 1 })
    order(second.id, 'b0000002', 10, { order_ticket: 'ORDER:82', part: 2, part_of: 'b0000001' })
    expect(lent().sort()).toEqual([[first.id, 'ORDER:71'], [second.id, 'ORDER:82']].sort())
  })

  it('the newest placed send’s alone: a pair after one order, and one order after a pair', () => {
    const [pairLast, oneLast] = [aPlan(), aPlan()]
    order(pairLast.id, 'a0000000', 10, { order_ticket: 'ORDER:70' })
    order(pairLast.id, 'a0000001', 20, { order_ticket: 'ORDER:71', part: 1 })
    order(pairLast.id, 'a0000002', 20, { order_ticket: 'ORDER:72', part: 2, part_of: 'a0000001' })
    order(oneLast.id, 'b0000001', 10, { order_ticket: 'ORDER:81', part: 1 })
    order(oneLast.id, 'b0000002', 10, { order_ticket: 'ORDER:82', part: 2, part_of: 'b0000001' })
    order(oneLast.id, 'b0000003', 20, { order_ticket: 'ORDER:83' })
    expect(lent().sort()).toEqual([[pairLast.id, 'ORDER:71'], [pairLast.id, 'ORDER:72'], [oneLast.id, 'ORDER:83']].sort())
  })
})
