import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import { createAccount } from '../repository/accounts.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard, updateCard } from '../repository/cards.ts'
import { insertExecutorOrder } from '../repository/executor-orders.ts'
import { makeAccount, makeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openPlansOf } from './read-plans.ts'

/**
 * **A two-target plan in the market snapshot** (PLAN-PARTS-2, D-1244): its halves, each with its own target, lots and the order of
 * the plan's newest send; what a one-target plan says is unchanged, its two added keys null.
 *
 * Red-proofs, this file alone: a half's order taken from any send; the second half's lots read as the total; the halves asked of
 * the plan alone, so an order still in MetaTrader left the file with the plan's second target.
 */
const DAY = '2026-10-12'
const NOW = Date.parse(`${DAY}T09:00:00.000Z`)
const TWO = { kind: 'PLAN', symbol: 'XAUUSD', direction: 'LONG', day: DAY, entry_price_scaled: 415_000, stop_price_scaled: 414_000, target_price_scaled: 416_000, volume_lots_hundredths: 17, target2_price_scaled: 418_000, part1_lots_hundredths: 9 } as const

let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

const order = (accountId: string, plan: string, id: string, more: Partial<ExecutorOrder>): void => {
  insertExecutorOrder(temp.db, {
    id, account_id: accountId, plan_card_id: plan, login: 96_440, status: 'PLACED', refusal: null, retcode: null, risk_minor: 2_000, expires_broker: `${DAY}T12:50:00`, order_ticket: null, position_ticket: null,
    cancel_id: null, cancel_reason: null, cancel_refusal: null, cancel_retcode: null, cancel_try: null, part: null, part_of: null, doubt: null, settled_by: null, settled_at: null, cancel_at: null, cancel_price: null,
    cancel_when: null, expiry_kind: 'SPECIFIED', ended_broker: null, ended_cause: null, expires_at: new Date(NOW + 3_000_000).toISOString(), replaces: null, last_ack_n: 1,
    created_at: `${DAY}T08:50:00.000Z`, updated_at: `${DAY}T08:50:00.000Z`, ...more,
  })
}

describe('a plan’s halves in the snapshot', () => {
  it('gives each half its target, its lots and its order of the newest send — and a one-target plan none', () => {
    const account = createAccount(temp.db, makeAccount({ mt5_account_number: 96_440 }))
    const two = createCard(temp.db, makeCard(account.id, TWO), BY_OWNER)
    const one = createCard(temp.db, makeCard(account.id, { ...TWO, target2_price_scaled: null, part1_lots_hundredths: null }), BY_OWNER)
    // An older send whose rows sort first by their second: only the send names its halves.
    order(account.id, two.id, 'zld00001', { status: 'REFUSED', refusal: 'MAX_PENDINGS', part: 1 })
    order(account.id, two.id, 'zld00002', { status: 'REFUSED', refusal: 'MAX_PENDINGS', part: 2, part_of: 'zld00001' })
    order(account.id, two.id, 'new00001', { part: 1, order_ticket: 'ORDER:71' })
    order(account.id, two.id, 'new00002', { part: 2, part_of: 'new00001', order_ticket: 'ORDER:72' })
    order(account.id, one.id, 'one00001', { order_ticket: 'ORDER:80' })
    const read = () => new Map(openPlansOf(temp.db, account, { nowMs: NOW }, new Map(), new Map()).map((plan) => [plan.ref, plan]))

    const [first, whole] = [read().get(two.ref ?? ''), read().get(one.ref ?? '')]
    expect(first).toMatchObject({ targetScaled: 416_000, lotsHundredths: 17, target2Scaled: 418_000 })
    expect(first?.halves).toMatchObject([
      { half: 1, targetScaled: 416_000, lotsHundredths: 9, executor: { status: 'PLACED', orderTicket: 'ORDER:71', mayBeLive: true } },
      { half: 2, targetScaled: 418_000, lotsHundredths: 8, executor: { status: 'PLACED', orderTicket: 'ORDER:72', mayBeLive: true } },
    ])
    expect(whole).toMatchObject({ executor: { orderTicket: 'ORDER:80' }, target2Scaled: null, halves: null })

    updateCard(temp.db, two.id, { target2_price_scaled: null, part1_lots_hundredths: null }, `${DAY}T12:25:00+03:30`, BY_OWNER)
    expect(read().get(two.ref ?? '')?.halves).toMatchObject([{ half: 1, targetScaled: 416_000, lotsHundredths: null, executor: { orderTicket: 'ORDER:71' } }, { half: 2, targetScaled: null, lotsHundredths: null, executor: { orderTicket: 'ORDER:72' } }])
  })
})
