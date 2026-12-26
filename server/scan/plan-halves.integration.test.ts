import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Ack } from '../../shared/executor/protocol.ts'
import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import { createAccount } from '../repository/accounts.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard, updateCard } from '../repository/cards.ts'
import { applyAck, insertExecutorOrder, listUnendedOrders } from '../repository/executor-orders.ts'
import { deleteCard } from '../repository/deleted-cards.ts'
import { withdrawPlan } from '../repository/plan-closures.ts'
import { makeAccount, makeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openPlansOf } from './read-plans.ts'

/**
 * **A two-target plan in the market snapshot** (PLAN-PARTS-2, D-1244): its halves, each with its own target, lots and the order of
 * the plan's newest send; what a one-target plan says is unchanged, its two added keys null.
 *
 * Red-proofs, this file alone: a half's order taken from any send; the second half's lots read as the total; the halves asked of
 * the plan alone, so an order still in MetaTrader left the file with the plan's second target. D-1247: the waiting plans not read; a
 * plan sent as one order read with them; an order past its window called live; the plan put last instead of where it stood.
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

/**
 * **A plan sent as two stays while an order of it is live** (D-1247; the owner's ruling of 2026-12-26): the first half's trade takes it
 * off the journal's open list, and the second still waits in MetaTrader.
 */
describe('a two-target plan with a half still waiting', () => {
  const at = `${DAY}T12:10:00+03:30`
  const seeded = () => {
    const account = createAccount(temp.db, makeAccount({ mt5_account_number: 96_440 }))
    const card = (minute: string, more: object = {}) => createCard(temp.db, makeCard(account.id, { ...TWO, occurred_at: `${DAY}T12:${minute}:00+03:30`, ...more }), BY_OWNER)
    const recorded = (plan: string) => createCard(temp.db, makeCard(account.id, { ...TWO, kind: 'TRADE', target2_price_scaled: null, part1_lots_hundredths: null, volume_lots_hundredths: 9, from_plan_card_id: plan, occurred_at: at }), BY_OWNER)
    const refs = (nowMs = NOW) => openPlansOf(temp.db, account, { nowMs }, new Map(), new Map()).map((plan) => plan.ref)
    return { account, card, recorded, refs }
  }
  const sentAsTwo = (accountId: string, plan: string): void => {
    order(accountId, plan, 'new00001', { part: 1, status: 'FILLED', order_ticket: 'ORDER:71', position_ticket: 'POSITION:71', ended_broker: `${DAY}T12:05:00` })
    order(accountId, plan, 'new00002', { part: 2, part_of: 'new00001', order_ticket: 'ORDER:72' })
  }

  it('keeps its place in the list after the first half is recorded, says both halves, and leaves when the last live order ends', () => {
    const { account, card, recorded, refs } = seeded()
    const [before, two, after] = [card('01'), card('02'), card('03')]
    sentAsTwo(account.id, two.id)
    recorded(two.id)
    expect(refs()).toEqual([before.ref, two.ref, after.ref])
    expect(openPlansOf(temp.db, account, { nowMs: NOW }, new Map(), new Map())[1]).toMatchObject({
      executor: { orderTicket: 'ORDER:72', mayBeLive: true },
      halves: [{ half: 1, executor: { status: 'FILLED', mayBeLive: false } }, { half: 2, lotsHundredths: 8, executor: { status: 'PLACED', mayBeLive: true } }],
    })
    const ended: Ack = { id: 'new00002', status: 'EXPIRED', at_broker: `${DAY}T12:50:00`, order: null, position: null, type: null, price: null, sl: null, tp: null, lots: null, code: null, reason: null, cause: null }
    expect(applyAck(temp.db, 'new00002', 2, ended, `${DAY}T09:20:00.000Z`)).toBe(true)
    expect(refs()).toEqual([before.ref, after.ref])
  })

  it('stays when he set it aside with a half still waiting; a deleted plan does not', () => {
    const { account, card, refs } = seeded()
    const two = card('02')
    sentAsTwo(account.id, two.id)
    withdrawPlan(temp.db, two.id, { id: '00000000-0000-4000-8000-0000000000aa', at: `${DAY}T09:00:00.000Z` }, BY_OWNER)
    expect(refs()).toEqual([two.ref])
    deleteCard(temp.db, two.id, `${DAY}T09:00:00.000Z`)
    expect(refs()).toEqual([])
  })

  it('leaves once the waiting order is past its window: no answer came, and nothing says it is live', () => {
    const { account, card, recorded, refs } = seeded()
    const two = card('02')
    sentAsTwo(account.id, two.id)
    recorded(two.id)
    expect(refs(NOW + 60 * 60_000)).toEqual([])
  })

  it('changes nothing for a plan sent as one order: its trade takes it off the list, whatever its order still says', () => {
    const { account, card, recorded, refs } = seeded()
    const [one, open] = [card('02', { target2_price_scaled: null, part1_lots_hundredths: null }), card('03')]
    order(account.id, one.id, 'one00001', { order_ticket: 'ORDER:80' })
    expect(refs()).toEqual([one.ref, open.ref])
    recorded(one.id)
    expect(listUnendedOrders(temp.db, account.id)).toHaveLength(1)
    expect(refs()).toEqual([open.ref])
  })
})
