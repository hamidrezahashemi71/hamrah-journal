import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { parseRequest } from '../../shared/executor/protocol-read.ts'
import { evaluate } from '../../shared/live-guard/evaluate.ts'
import type { GuardFacts } from '../../shared/live-guard/facts.ts'
import { deal, facts, NOON, position } from '../../shared/live-guard/test-facts.ts'
import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import type { JudgedDay } from '../live/judged-day.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { addDayEnd } from '../repository/day-ends.ts'
import { deleteCard } from '../repository/deleted-cards.ts'
import { getExecutorOrder, insertExecutorOrder } from '../repository/executor-orders.ts'
import { makeAccount, makeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { cancelSend } from './cancel-parts.ts'
import { dayGateOf } from './day-reason.ts'
import { createExecFiles } from './exec-files.ts'
import { createExecutorPass } from './pass.ts'
import type { ExecutorDeps } from './service.ts'
import { createExecutorTokenStore } from './token-store.ts'

/**
 * **R6 at its most, and a waiting half** (PLAN-PARTS-2, D-1242; the owner's rulings of 2026-12-26: "half 2 stands, narrowly", "a
 * two-part trade counts as one trade"). The pass over a real ledger, the EA's folder a temp one (rule 18), the live guard's fixture day.
 *
 * The pair: orders 71 and 72; half 1 fills as position 1. Another plan's one order is 80; another trade is position 9.
 *
 * Red-proofs, this file alone: the exception widened to the mood gate, to R9, to his «پایان روز»; a half standing once the other
 * has closed; a CANCEL_ALL written beside a half that stands; the retry not asking.
 */
const LOGIN = 96_440
const NOW = new Date((NOON - 180 * 60) * 1000)
const utc = (ms: number): string => new Date(ms).toISOString()
const PLAN = {
  kind: 'PLAN', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 415_000, stop_price_scaled: 414_000, target_price_scaled: 416_000, volume_lots_hundredths: 5,
  target2_price_scaled: 418_000, part1_lots_hundredths: 3, day: '2026-10-12', occurred_at: '2026-10-12T11:00:00+03:30',
} as const

let temp: TempDb
let folder: string
let accountId: string
let judged: JudgedDay
let now: Date
let serial: number

beforeEach(() => {
  temp = makeTempDb()
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-standing-half-'))
  serial = 0
  now = NOW
  accountId = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN, rr_min_hundredths: null })).id
  recordOffset(temp.db, { account_id: accountId, login: LOGIN, broker_day: '2026-10-11', offset_minutes: 180, measured_at: '2026-10-11T12:00:00+03:30' })
  createExecutorTokenStore(path.join(temp.dataRoot, 'secrets')).write('h4mr4h-t0ken-0123456789')
  judge()
})
afterEach(() => {
  temp.cleanup()
  fs.rmSync(folder, { recursive: true, force: true })
})

const deps = (): ExecutorDeps => ({
  db: temp.db, files: createExecFiles({ folder, override: true }), token: createExecutorTokenStore(path.join(temp.dataRoot, 'secrets')), judgedOf: () => judged, now: () => now,
  randomBytes: () => { serial += 1; return Uint8Array.from([serial, 1, 2, 3, 4, 5, 6, 7]) },
})
const tick = (): void => { createExecutorPass({ ...deps(), report: (cause) => { throw cause } }).tick() }
const cancels = () => fs.readdirSync(folder).filter((name) => name.startsWith('req-')).map((name) => parseRequest(fs.readFileSync(path.join(folder, name), 'utf8')))
const row = (order: ExecutorOrder): ExecutorOrder => {
  const found = getExecutorOrder(temp.db, order.id)
  if (found === null) throw new Error('no row')
  return found
}
const reasons = (...orders: ExecutorOrder[]) => orders.map((order) => row(order).cancel_reason)

type Asked = Omit<NonNullable<Parameters<typeof facts>[0]>, 'deals' | 'positions'>
/** The day as the guard reads it: half 1 open, closed or not filled yet, `others` more trades, and his most (1 by default). */
function judge(half1: 'waiting' | 'open' | 'closed' = 'waiting', more: Asked = {}, others = 0, max: number | null = 1): void {
  const opening = deal({ entry: 'IN', position_id: 1, order: 71, volume_lots_hundredths: 3, broker_time_unix: NOON - 300 })
  const closing = deal({ entry: 'OUT', deal_type: 'SELL', position_id: 1, order: 75, volume_lots_hundredths: 3, broker_time_unix: NOON - 100 })
  const trade = [deal({ entry: 'IN', symbol: 'EURUSD', position_id: 9, order: 90, broker_time_unix: NOON - 200 }), deal({ entry: 'OUT', symbol: 'EURUSD', deal_type: 'SELL', position_id: 9, broker_time_unix: NOON - 150 })]
  const given = facts({
    ...more, settings: { max_trades_per_day: max, ...more.settings },
    deals: [...(half1 === 'waiting' ? [] : [opening]), ...(half1 === 'closed' ? [closing] : []), ...(others === 1 ? trade : [])],
    positions: half1 === 'open' ? [position({ ticket: 'POSITION:1', volume_lots_hundredths: 3 })] : [],
  })
  if (given.today === null) throw new Error('unread')
  const guard: GuardFacts = { ...given, today: { ...given.today, pairs: new Map([[72, 71]]) } }
  judged = { accountId, facts: guard, evaluation: evaluate(guard, []), deals: [], dealsAtMs: now.getTime(), atMs: now.getTime() }
}

function placed(more: Partial<ExecutorOrder>): ExecutorOrder {
  serial += 1
  const order: ExecutorOrder = {
    id: `order${String(serial).padStart(3, '0')}`, account_id: accountId, plan_card_id: null, login: LOGIN, status: 'PLACED', refusal: null, retcode: null, risk_minor: 2_000,
    expires_broker: '2026-10-12T12:50:00', order_ticket: null, position_ticket: null, cancel_id: null, cancel_reason: null, cancel_refusal: null, cancel_retcode: null, cancel_try: null, part: null, part_of: null,
    doubt: null, settled_by: null, settled_at: null, cancel_at: null, cancel_price: null, cancel_when: null, expiry_kind: 'SPECIFIED', ended_broker: null, ended_cause: null,
    expires_at: utc(NOW.getTime() + 50 * 60_000), replaces: null, last_ack_n: 1, created_at: utc(NOW.getTime() - 600_000), updated_at: utc(NOW.getTime() - 590_000), ...more,
  }
  insertExecutorOrder(temp.db, order)
  return order
}
/** Half 1 filled (or still waiting), half 2 waiting. */
function pair(first: 'FILLED' | 'PLACED' = 'FILLED', second: Partial<ExecutorOrder> = {}) {
  const planId = createCard(temp.db, makeCard(accountId, PLAN), BY_OWNER).id
  const one = placed({ plan_card_id: planId, part: 1, order_ticket: 'ORDER:71', status: first, position_ticket: first === 'FILLED' ? 'POSITION:1' : null, ended_broker: first === 'FILLED' ? '2026-10-12T11:55:00' : null })
  return { planId, one, two: placed({ plan_card_id: planId, part: 2, part_of: one.id, order_ticket: 'ORDER:72', ...second }) }
}
const single = (more: Partial<ExecutorOrder> = {}): ExecutorOrder =>
  placed({ plan_card_id: createCard(temp.db, makeCard(accountId, { ...PLAN, target2_price_scaled: null, part1_lots_hundredths: null }), BY_OWNER).id, order_ticket: 'ORDER:80', ...more })

describe('R6 at its most', () => {
  it('leaves the waiting half standing while the other is an open position — and the day still reads as stopped by R6', () => {
    const { two } = pair()
    judge('open')
    tick()
    expect(cancels()).toEqual([])
    expect(row(two)).toMatchObject({ status: 'PLACED', cancel_id: null })
    expect(dayGateOf(deps(), accountId, now)).toEqual({ rule: 'R6', n: 1, max: 1 })
  })

  it('removes it once the other half has closed, as any waiting order', () => {
    const { two } = pair()
    judge('closed')
    tick()
    expect(cancels()).toMatchObject([{ op: 'CANCEL_ALL', reason: 'GATE_R6' }])
    expect(reasons(two)).toEqual(['GATE_R6'])
  })

  it('removes a whole pair still waiting when another trade reaches the most', () => {
    const { one, two } = pair('PLACED')
    judge('waiting', {}, 1)
    tick()
    expect(cancels()).toMatchObject([{ op: 'CANCEL_ALL', reason: 'GATE_R6' }])
    expect(reasons(one, two)).toEqual(['GATE_R6', 'GATE_R6'])
  })

  it('takes a one-target order as before: one CANCEL_ALL', () => {
    const order = single()
    judge('waiting', {}, 1)
    tick()
    expect(cancels()).toMatchObject([{ op: 'CANCEL_ALL', reason: 'GATE_R6' }])
    expect(reasons(order)).toEqual(['GATE_R6'])
  })

  it('beside a half that stands, takes another plan’s order by its own name: a CANCEL_ALL would take the half too', () => {
    const { two } = pair()
    const other = single()
    judge('open')
    tick()
    expect(cancels()).toMatchObject([{ op: 'CANCEL', target: other.id, reason: 'GATE_R6' }])
    expect(reasons(other, two)).toEqual(['GATE_R6', null])
  })

  it('and so beside a half whose own cancel the EA refused: it still stands in MetaTrader', () => {
    pair('FILLED', { cancel_id: 'cancel01', cancel_reason: 'GATE_R6', cancel_at: utc(NOW.getTime() - 1_000), cancel_refusal: 'SEND_FAILED', cancel_retcode: 10_031 })
    const other = single()
    judge('open')
    tick()
    expect(cancels()).toMatchObject([{ op: 'CANCEL', target: other.id }])
  })

  it('stands by the ledger’s pair when the judging is older than its own PLACED answer, and does not know the pair yet', () => {
    const { two } = pair()
    judge('open')
    const { today } = judged.facts
    if (today === null) throw new Error('unread')
    judged = { ...judged, facts: { ...judged.facts, today: { ...today, pairs: new Map() } } }
    tick()
    expect(cancels()).toEqual([])
    expect(reasons(two)).toEqual([null])
  })

  it.each([
    ['sent, its answer not read', { status: 'SENT', order_ticket: null, last_ack_n: 0 }],
    ['refused in doubt', { status: 'REFUSED', refusal: 'SEND_FAILED', order_ticket: null }],
  ] as const)('beside a half that may stand in MetaTrader (%s), no CANCEL_ALL is written', (_, second) => {
    pair('FILLED', second)
    const other = single()
    judge('open')
    tick()
    expect(cancels()).toMatchObject([{ op: 'CANCEL', target: other.id, reason: 'GATE_R6' }])
  })

  it('half 1 stands as half 2 does, when half 2 filled first', () => {
    const { one } = pair('PLACED', { status: 'FILLED', position_ticket: 'POSITION:1', ended_broker: '2026-10-12T11:55:00' })
    judge('open')
    const { today } = judged.facts
    if (today === null) throw new Error('unread')
    judged = { ...judged, facts: { ...judged.facts, today: { ...today, deals: today.deals.map((one) => ({ ...one, order: 72 })) } } }
    tick()
    expect(cancels()).toEqual([])
    expect(reasons(one)).toEqual([null])
  })

  it.each([
    ['still open: two legs open together are one trade even unpaired', 'open', 0],
    ['closed by then: unpaired, the second fill would be a trade past the most', 'closed', 1],
  ] as const)('half 2 filling after the most was reached raises no R6 beside the one half 1 raised, half 1 %s', (_, half1, unpaired) => {
    judge(half1)
    const { today } = judged.facts
    if (today === null) throw new Error('unread')
    const deals = [...today.deals, deal({ entry: 'IN', position_id: 2, order: 72, volume_lots_hundredths: 2, broker_time_unix: NOON - 60 })]
    const positions = [...judged.facts.positions, position({ ticket: 'POSITION:2', volume_lots_hundredths: 2 })]
    const reached = judged.evaluation.alerts.filter((alert) => alert.rule === 'R6').map((alert) => ({ ...alert, broker_time_unix: NOON - 300 }))
    expect(reached).toHaveLength(1)
    const r6 = (pairs: ReadonlyMap<number, number>) =>
      evaluate({ ...judged.facts, positions, today: { ...today, deals, pairs } }, reached).alerts.filter((alert) => alert.rule === 'R6')
    expect(r6(new Map([[72, 71]]))).toEqual([])
    expect(r6(new Map())).toHaveLength(unpaired)
  })

  it('a refused R6 cancel is not tried again on a half that now stands, and is once the other half has closed', () => {
    const { two } = pair('FILLED', { cancel_id: 'cancel01', cancel_reason: 'GATE_R6', cancel_at: utc(NOW.getTime() - 60_000), cancel_refusal: 'SEND_FAILED', cancel_retcode: 10_031 })
    judge('open')
    tick()
    expect(cancels()).toEqual([])
    judge('closed')
    tick()
    expect(cancels()).toMatchObject([{ op: 'CANCEL', target: two.id, reason: 'GATE_R6' }])
  })
})

describe('every other reason takes the half as it does today, R6 at its most or not', () => {
  const greedy = { moods: [{ mood: 'GREEDY' as const, at: '2026-10-12T08:00:00.000Z' }] }

  it.each([['at its most', 1], ['off', null]] as const)('the mood gate, R6 %s', (_, max) => {
    const { two } = pair()
    judge('open', greedy, 0, max)
    tick()
    expect(reasons(two)).toEqual(['GATE_R29'])
  })

  it('R9: the half’s risk above the room', () => {
    const { two } = pair('FILLED', { risk_minor: 9_000 })
    judge('open', { settings: { budget_bp: 100 } })
    tick()
    expect(reasons(two)).toEqual(['GATE_R9'])
  })

  it('R1: the day’s loss at its limit', () => {
    const { two } = pair()
    judge('open', { floating_minor: -20_000 })
    tick()
    expect(reasons(two)).toEqual(['GATE_R1'])
  })

  it('his «پایان روز»', () => {
    const { two } = pair()
    addDayEnd(temp.db, { id: '0b8f6a52-53a5-4b0e-9a37-3f5c0c0a7a11', account_id: accountId, broker_day: '2026-10-12', ended_at: '2026-10-12T09:00:00.000Z', ended_by: 'MANUAL', end_note: null })
    judge('open')
    tick()
    expect(reasons(two)).toEqual(['DAY_END'])
  })

  it('its plan closed', () => {
    const { planId, two } = pair()
    deleteCard(temp.db, planId, '2026-10-12T12:00:00+03:30')
    judge('open')
    tick()
    expect(reasons(two)).toEqual(['PLAN_CLOSED'])
  })

  it('his own «لغو سفارش»', () => {
    const { two } = pair()
    judge('open')
    expect(cancelSend(deps(), row(two))).toEqual([two.id])
    expect(reasons(two)).toEqual(['OWNER'])
  })
})
