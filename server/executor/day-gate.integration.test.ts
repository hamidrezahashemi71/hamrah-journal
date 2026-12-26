import { randomUUID } from 'node:crypto'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { JUDGED_FRESH_MS } from '../../shared/executor/send-gates.ts'
import { evaluate } from '../../shared/live-guard/evaluate.ts'
import type { GuardFacts } from '../../shared/live-guard/facts.ts'
import { deal, facts, NOON } from '../../shared/live-guard/test-facts.ts'
import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import type { JudgedDay } from '../live/judged-day.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { addDayEnd } from '../repository/day-ends.ts'
import { insertExecutorOrder, listAllExecutorOrders } from '../repository/executor-orders.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { dayGateOf } from './day-reason.ts'

/**
 * **"Is the day stopped?", as E-6 reads it now — lent to the guard's status** (GUARD-READ-1 G1, D-1147; the plan's §3.7,
 * "the one source of stopped"). `dayGateOf` is the pass's own `dayReasonOf` over E-6's own set of orders (`awaitsDayGate`),
 * said as the page says it. It reads only: nothing here writes a file or a row (it is handed no folder at all).
 *
 * The live guard's fixture day (`test-facts.ts`): broker 2026-10-12 noon, UTC+3, 10,000.00 at the day's start.
 * Red-proofs, this file alone: the pass's set of orders swapped for `reasonNowOf`'s (an order already cancelled counted for
 * R9); a stale judging read as fresh; R6 said without its count; R29 without its mood; his «پایان روز» said only with a
 * judging.
 */
const LOGIN = 96_440
const NOW = new Date((NOON - 180 * 60) * 1000)
const utc = (ms: number): string => new Date(ms).toISOString()

let temp: TempDb
let accountId: string
let judged: JudgedDay | null

beforeEach(() => {
  temp = makeTempDb()
  accountId = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN, rr_min_hundredths: null })).id
  recordOffset(temp.db, { account_id: accountId, login: LOGIN, broker_day: '2026-10-11', offset_minutes: 180, measured_at: '2026-10-11T12:00:00+03:30' })
  judged = null
})
afterEach(() => {
  temp.cleanup()
})

const gate = (at: Date = NOW) => dayGateOf({ db: temp.db, judgedOf: () => judged }, accountId, at)
const judging = (guard: GuardFacts, atMs = NOW.getTime()): JudgedDay => ({ accountId, facts: guard, evaluation: evaluate(guard, []), deals: [], dealsAtMs: atMs, atMs })
const endDay = (): void => {
  addDayEnd(temp.db, { id: randomUUID(), account_id: accountId, broker_day: '2026-10-12', ended_at: '2026-10-12T09:00:00.000Z', ended_by: 'MANUAL', end_note: null })
}

/** A placed order, live for fifty more minutes — `more` makes it otherwise. */
function placed(more: Partial<ExecutorOrder> = {}): ExecutorOrder {
  const order: ExecutorOrder = {
    id: randomUUID().replaceAll('-', '').slice(0, 8), account_id: accountId, plan_card_id: null, login: LOGIN, status: 'PLACED', refusal: null, retcode: null, risk_minor: 6_000,
    expires_broker: '2026-10-12T12:50:00', order_ticket: 'ORDER:405771851', position_ticket: null, cancel_id: null, cancel_reason: null, cancel_refusal: null, cancel_retcode: null, cancel_try: null, part: null, part_of: null,
    doubt: null, settled_by: null, settled_at: null, cancel_at: null, cancel_price: null, cancel_when: null, expiry_kind: 'SPECIFIED', ended_broker: null, ended_cause: null,
    expires_at: utc(NOW.getTime() + 50 * 60_000), replaces: null, last_ack_n: 1, created_at: utc(NOW.getTime() - 600_000), updated_at: utc(NOW.getTime() - 590_000), ...more,
  }
  insertExecutorOrder(temp.db, order)
  return order
}

describe('the day gate lent to the guard’s status', () => {
  it('is null with no judging and no «پایان روز» — and with a green judging', () => {
    expect(gate()).toBeNull()
    judged = judging(facts())
    expect(gate()).toBeNull()
  })

  it('says each red gate as E-6 reads it — R6 with its count and his most, R29 with the mood that holds', () => {
    judged = judging(facts({ deals: [deal({ entry: 'OUT', profit_minor: -20_000 })] }))
    expect(gate()).toEqual({ rule: 'R1' })
    judged = judging(facts({ settings: { max_trades_per_day: 1 }, deals: [deal({ entry: 'IN' })] }))
    expect(gate()).toEqual({ rule: 'R6', n: 1, max: 1 })
    judged = judging(facts({ moods: [{ mood: 'GREEDY', at: '2026-10-12T08:00:00.000Z' }] }))
    expect(gate()).toEqual({ rule: 'R29', mood: 'GREEDY' })
  })

  it('in E-6’s own order: R1 before the mood gate, the mood gate before his «پایان روز»', () => {
    endDay()
    judged = judging(facts({ moods: [{ mood: 'GREEDY', at: '2026-10-12T08:00:00.000Z' }] }))
    expect(gate()).toEqual({ rule: 'R29', mood: 'GREEDY' })
    judged = judging(facts({ moods: [{ mood: 'GREEDY', at: '2026-10-12T08:00:00.000Z' }], deals: [deal({ entry: 'OUT', profit_minor: -20_000 })] }))
    expect(gate()).toEqual({ rule: 'R1' })
  })

  it('his «پایان روز» stops the day with a judging or without one — and a stale judging reads nothing red', () => {
    endDay()
    expect(gate()).toEqual({ rule: 'DAY_END' })
    judged = judging(facts({ moods: [{ mood: 'GREEDY', at: '2026-10-12T08:00:00.000Z' }] }), NOW.getTime() - JUDGED_FRESH_MS - 1)
    expect(gate()).toEqual({ rule: 'DAY_END' })
  })

  it('a stale judging is no red day: an unread day is not a red one', () => {
    judged = judging(facts({ deals: [deal({ entry: 'OUT', profit_minor: -20_000 })] }), NOW.getTime() - JUDGED_FRESH_MS - 1)
    expect(gate()).toBeNull()
    judged = judging(facts({ deals: [deal({ entry: 'OUT', profit_minor: -20_000 })] }), NOW.getTime() - JUDGED_FRESH_MS)
    expect(gate()).toEqual({ rule: 'R1' })
  })

  it('R9 over E-6’s own orders only — a live order whose risk is above the room; one already cancelled, or past its window, is not', () => {
    judged = judging(facts({ settings: { budget_bp: 50 } })) // 0.5 % of 10,000.00: 50.00 of room
    expect(gate()).toBeNull()
    placed({ cancel_id: 'zzzzzzz1', cancel_reason: 'PLAN_CLOSED', cancel_at: utc(NOW.getTime() - 5_000) })
    placed({ expires_at: utc(NOW.getTime() - 6 * 60_000) }) // past its expiry and the five minutes' grace
    expect(gate(), 'an order with its cancel written, an order past its window').toBeNull()
    placed({ risk_minor: 5_000 })
    expect(gate(), '50.00 at risk: inside the room').toBeNull()
    placed()
    expect(gate()).toEqual({ rule: 'R9' })
  })

  it('R9 counts a two-target send once, at its halves’ sum (PLAN-PARTS-2, D-1238) — and a half alone once the other has ended', () => {
    judged = judging(facts({ settings: { budget_bp: 50 } })) // 50.00 of room
    const one = placed({ risk_minor: 3_000, part: 1 })
    expect(gate(), '30.00 alone fits').toBeNull()
    placed({ risk_minor: 2_100 })
    expect(gate(), 'another plan’s order is judged by itself, as before').toBeNull()
    placed({ risk_minor: 2_000, part: 2, part_of: one.id })
    expect(gate(), '30.00 + 20.00 is the room itself').toBeNull()
    const other = placed({ risk_minor: 3_000, part: 1 })
    placed({ risk_minor: 2_001, part: 2, part_of: other.id })
    expect(gate(), '30.00 + 20.01 is above it, though each half fits').toEqual({ rule: 'R9' })
  })

  it('a half whose other half has ended is judged at its own risk', () => {
    judged = judging(facts({ settings: { budget_bp: 50 } }))
    const one = placed({ risk_minor: 3_000, part: 1, status: 'REMOVED', ended_broker: '2026-10-12T11:55:00' })
    placed({ risk_minor: 3_000, part: 2, part_of: one.id })
    expect(gate()).toBeNull()
  })

  it('writes nothing: the ledger is as it was', () => {
    placed()
    judged = judging(facts({ settings: { budget_bp: 50 } }))
    const before = listAllExecutorOrders(temp.db)
    expect(gate()).toEqual({ rule: 'R9' })
    expect(listAllExecutorOrders(temp.db)).toEqual(before)
  })
})
