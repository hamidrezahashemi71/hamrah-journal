import { Hono } from 'hono'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { ENDED_GRACE_MS } from '../../shared/plan-lapse.ts'
import { evaluate } from '../../shared/live-guard/evaluate.ts'
import { deal, facts, NOON } from '../../shared/live-guard/test-facts.ts'
import type { Deal } from '../../shared/schemas/deal.ts'
import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import type { OwnClosureSource } from '../../shared/schemas/plan-closure.ts'
import { executorRoutes } from '../http/executor-routes.ts'
import type { JudgedDay } from '../live/judged-day.ts'
import { createLapsePass } from '../plan-lapse/pass.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { BY_OWNER, listRevisions } from '../repository/card-revisions.ts'
import { createCard, getCard, updateCard } from '../repository/cards.ts'
import { deleteCard } from '../repository/deleted-cards.ts'
import { insertExecutorOrder, listOrdersOfPlan } from '../repository/executor-orders.ts'
import { addPlanConditionEvent } from '../repository/plan-condition-events.ts'
import { closeOwn, getClosure, insertBrokerClosure } from '../repository/plan-closures.ts'
import { holdByHand, releaseHandHold } from '../repository/plan-hand-holds.ts'
import { setScenario } from '../repository/scenario-groups.ts'
import { makeAccount, makeCard, testId } from '../test-support/fixtures.ts'
import { flatTerminal } from '../test-support/flat-terminal.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { NO_QUOTES } from '../terminal/quote-source.ts'
import type { ExecFiles } from './exec-files.ts'
import type { ExecutorTokenStore } from './token-store.ts'

/**
 * **«تمدید…» on the server** (SCAN-2, D-1268) — the route over a temp journal. It lifts the closure and sets the time in one
 * transaction with one line of history, and **sends nothing**: no ledger row, and the executor's folder is a thing that throws.
 * Red-proofed against this file alone: a deal of the expired order not looked for; the read not asked to be after its end; an alternative's fill asked of its trade alone; the plan's own trade not asked for.
 */
const LOGIN = 96_440
const NOW = new Date((NOON - 180 * 60) * 1000) // noon on the broker's clock (UTC+3)
const ago = (minutes: number): string => new Date(NOW.getTime() - minutes * 60_000).toISOString()
const PLAN = { kind: 'PLAN', timeframe: 'M5', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 415_000, stop_price_scaled: 414_000, target_price_scaled: 417_000, volume_lots_hundredths: 5, plan_expiry_broker_minute: 710, day: '2026-10-12', occurred_at: '2026-10-12T11:00:00+03:30' } as const
const never = (): never => { throw new Error('«تمدید…» touched the executor’s folder') }
const FILES = new Proxy({}, { get: never }) as ExecFiles

let temp: TempDb
let accountId: string
let planId: string
let deals: readonly Deal[]
let dealsAtMs: number | null
let judged: boolean

beforeEach(() => {
  temp = makeTempDb()
  deals = []
  dealsAtMs = NOW.getTime()
  judged = true
  accountId = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN })).id
  recordOffset(temp.db, { account_id: accountId, login: LOGIN, broker_day: '2026-10-11', offset_minutes: 180, measured_at: '2026-10-11T12:00:00+03:30' })
  planId = createCard(temp.db, makeCard(accountId, { ...PLAN, created_at: ago(60), updated_at: ago(60) }), BY_OWNER).id
  expired()
})
afterEach(() => { temp.cleanup() })

/** Sent 55 minutes ago, ended by its time ten minutes ago. */
function expired(more: Partial<ExecutorOrder> = {}): ExecutorOrder {
  return insertExecutorOrder(temp.db, {
    id: 'expired1', account_id: accountId, plan_card_id: planId, login: LOGIN, status: 'EXPIRED', refusal: null, retcode: null, risk_minor: 5_200,
    expires_broker: '2026-10-12T11:50:00', order_ticket: 'ORDER:385816903', position_ticket: null, cancel_id: null, cancel_reason: null, cancel_refusal: null, cancel_retcode: null, cancel_try: null,
    part: null, part_of: null, doubt: null, settled_by: null, settled_at: null, cancel_at: null, cancel_price: null, cancel_when: null, expiry_kind: 'SPECIFIED',
    ended_broker: '2026-10-12T11:50:00', ended_cause: null, expires_at: ago(10), replaces: null, last_ack_n: 2, created_at: ago(55), updated_at: ago(10), ...more,
  })
}
const close = (source: OwnClosureSource): void => { closeOwn(temp.db, planId, source, { id: testId('closure'), at: ago(5) }, { by: 'system' }) }
const judgedOf = (): JudgedDay | null => (judged ? { accountId, facts: facts(), evaluation: evaluate(facts(), []), deals, dealsAtMs, atMs: NOW.getTime() } : null)
const press = async (until = '12:45'): Promise<{ status: number; body: Record<string, unknown> }> => {
  const app = new Hono().route('/api/executor', executorRoutes({
    db: temp.db, files: FILES, token: FILES as unknown as ExecutorTokenStore, judgedOf, now: () => NOW, randomBytes: never, quotes: NO_QUOTES, terminal: flatTerminal(LOGIN),
  }))
  const response = await app.request(`/api/executor/plans/${planId}/extend`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ until }) })
  return { status: response.status, body: (await response.json()) as Record<string, unknown> }
}
const state = () => ({ card: getCard(temp.db, planId), closure: getClosure(temp.db, planId), revisions: listRevisions(temp.db, planId), orders: listOrdersOfPlan(temp.db, planId) })
/** Refused, and nothing at all written. */
async function refusedWith(why: string, until?: string): Promise<void> {
  const before = state()
  expect(await press(until)).toMatchObject({ status: 409, body: { refused: why } })
  expect(state()).toEqual(before)
}

describe('an expired plan extended', () => {
  it('its closure is lifted and its time set, in one line of its history; nothing else of it moves, and nothing is sent', async () => {
    close('EXPIRED')
    const before = state()
    expect((await press()).status).toBe(200)
    const after = state()
    expect(after.closure).toBeNull()
    expect(after.card).toEqual({ ...before.card, plan_expiry_broker_minute: 765, updated_at: after.card?.updated_at })
    expect(after.revisions).toHaveLength(before.revisions.length + 1)
    expect(after.revisions.find((one) => !before.revisions.some((old) => old.id === one.id))).toMatchObject({
      actor: 'owner',
      changes: [{ field: 'plan_closure', from: 'EXPIRED', to: null }, { field: 'plan_extended', from: null, to: 765 }, { field: 'plan_expiry_broker_minute', from: 710, to: 765 }],
    })
    expect(after.orders).toEqual(before.orders)
  })

  it('still open in its fifteen minutes, and to the very time it held: the line is written all the same', async () => {
    expect((await press('12:10')).status).toBe(200)
    expect((await press('12:10')).status).toBe(200)
    expect(state().revisions[0]?.changes).toEqual([{ field: 'plan_extended', from: null, to: 730 }])
  })

  it.each([['closed', true], ['still open', false]])('%s: it closes by itself 15 minutes after the press unless it is sent — never at its new time', async (_name, closed) => {
    if (closed) close('EXPIRED')
    await press('14:00')
    const lapse = createLapsePass({ db: temp.db, newId: () => testId('closure'), dealtOf: () => ({ tickets: new Set<string>(), dealsAtMs: NOW.getTime() }), report: (cause) => { throw cause } })
    expect(lapse.tick(new Date(NOW.getTime() + ENDED_GRACE_MS - 60_000))).toBe(0)
    expect(lapse.tick(new Date(NOW.getTime() + ENDED_GRACE_MS + 60_000))).toBe(1)
    expect(getClosure(temp.db, planId)?.source).toBe('EXPIRED')
  })
})

describe('refused, and nothing written', () => {
  it('a closure by the broker’s evidence', async () => {
    const own = createCard(temp.db, makeCard(accountId, { ...PLAN, mt5_ticket: 'ORDER:77' }), BY_OWNER)
    insertBrokerClosure(temp.db, { id: testId('closure'), card_id: own.id, order_ticket: 'ORDER:77', order_state: 'EXPIRED', broker_time: '2026-10-12T11:50:00', closed_at: ago(5), created_at: ago(5) }, { by: 'sync' })
    planId = own.id
    await refusedWith('broker')
  })

  it('a plan closed by its structural cancel', async () => {
    close('STRUCTURAL')
    await refusedWith('structural')
  })

  it('its structural cancel’s level touched, though nothing closed it for that', async () => {
    updateCard(temp.db, planId, { structural_cancel_price_scaled: 414_500, structural_cancel_reason: 'under the floor' }, ago(56), BY_OWNER)
    addPlanConditionEvent(temp.db, {
      id: testId('touch'), account_id: accountId, card_id: planId, symbol: 'XAUUSD', side: 'LONG', condition: 'STRUCTURAL_CANCEL', invalidation_kind: null, fired_time: NOON - 1_800, bar_time: NOON - 1_860,
      level_scaled: 414_500, price_scaled: 414_400, price_scale: 100, broker_offset_minutes: 180, broker_day: '2026-10-12', detected_at: ago(30), cancel_when: 'LE',
    })
    await refusedWith('structural')
  })

  it('one he put aside himself', async () => {
    close('WITHDRAWN')
    await refusedWith('withdrawn')
  })

  it('while «دستی گذاشتم» stands: a second order could follow his own; released, it may', async () => {
    holdByHand(temp.db, planId, ago(4))
    await refusedWith('by-hand')
    releaseHandHold(temp.db, planId, ago(3))
    expect((await press()).status).toBe(200)
  })

  const SHORT = { ...PLAN, direction: 'SHORT', stop_price_scaled: 416_000, target_price_scaled: 413_000 } as const
  /** An either/or alternative of the plan. */
  const alternative = (more: object = {}): string => {
    const other = createCard(temp.db, makeCard(accountId, { ...SHORT, ...more }), BY_OWNER)
    setScenario(temp.db, planId, other.id, { newId: () => testId('group'), at: ago(50) })
    return other.id
  }
  it('but «دستی گذاشتم» on an alternative does not stop it: nothing is sent, and the send after it refuses (D-1274)', async () => {
    holdByHand(temp.db, alternative(), ago(4))
    expect((await press()).status).toBe(200)
  })
  const tradeOf = (plan: string, more: object = {}): string =>
    createCard(temp.db, makeCard(accountId, { ...SHORT, kind: 'TRADE', plan_expiry_broker_minute: null, from_plan_card_id: plan, ...more }), BY_OWNER).id

  it('an either/or alternative of it filled, closed or still open: it would come back not taken, and never close by itself', async () => {
    const other = alternative()
    expect((await press('12:40')).status).toBe(200) // an alternative still open refuses nothing
    tradeOf(other)
    await refusedWith('other-filled')
    close('EXPIRED')
    await refusedWith('other-filled')
  })

  it('an alternative that filled with no live #trade of it: its row says so, its trade in the bin or never recorded', async () => {
    const other = alternative()
    expired({ id: 'other001', plan_card_id: other, status: 'FILLED', order_ticket: 'ORDER:9', position_ticket: 'POSITION:9', ended_broker: null })
    await refusedWith('other-filled')
    deleteCard(temp.db, tradeOf(other), ago(1))
    await refusedWith('other-filled')
  })

  it('an alternative the EA called expired: refused when a deal of the day names it, never for an end not read yet', async () => {
    const other = alternative()
    expired({ id: 'other001', plan_card_id: other, order_ticket: 'ORDER:9', updated_at: NOW.toISOString() })
    expect((await press('12:40')).status).toBe(200)
    deals = [deal({ entry: 'IN', order: 9, broker_time_unix: NOON - 1_200 })]
    await refusedWith('other-filled')
  })

  it('an alternative he placed himself: refused once a deal names its order, or its ticket is a position', async () => {
    alternative({ mt5_ticket: 'ORDER:9' })
    expect((await press('12:40')).status).toBe(200)
    deals = [deal({ entry: 'IN', order: 9, broker_time_unix: NOON - 1_200 })]
    await refusedWith('other-filled')
    deals = []
    alternative({ mt5_ticket: 'POSITION:10' })
    await refusedWith('other-filled')
  })

  it('a trade recorded from the plan itself, by hand: no order of the journal names it', async () => {
    tradeOf(planId, { direction: 'LONG', stop_price_scaled: 414_000, target_price_scaled: 417_000 })
    await refusedWith('recorded')
  })

  it('an order the EA called expired that a deal of the day names (D-718)', async () => {
    deals = [deal({ entry: 'IN', order: 385_816_903, broker_time_unix: NOON - 1_200 })]
    await refusedWith('filled')
  })

  it('no read of the deals since the order ended, and none at all', async () => {
    dealsAtMs = Date.parse(ago(10))
    await refusedWith('deals-unread')
    dealsAtMs = null
    await refusedWith('deals-unread')
  })

  it('no judging: the broker’s clock is not known', async () => {
    judged = false
    await refusedWith('no-clock')
  })

  it('a second order still waiting', async () => {
    expired({ id: 'placed01', status: 'PLACED', expires_broker: '2026-10-12T12:30:00', expires_at: ago(-30), order_ticket: 'ORDER:2', ended_broker: null, last_ack_n: 1, created_at: ago(8), updated_at: ago(8) })
    await refusedWith('live')
  })

  it('a time already past, or one after the broker’s day', async () => {
    await refusedWith('time', '11:59')
    await refusedWith('time', '23:59')
  })

  it('a time that is no clock, and a plan that is not there', async () => {
    expect((await press('25:00')).status).toBe(400)
    planId = testId('nobody')
    expect((await press()).status).toBe(404)
  })
})

