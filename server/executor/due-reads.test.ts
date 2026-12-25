import { describe, expect, it } from 'vitest'

import { CANCEL_ANSWER_MS, type ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import { SETTLE_ABSENT_AFTER_MS } from '../../shared/executor/settle.ts'
import { createDueReads, LOOK_AGAIN_AFTER_MS } from './due-reads.ts'

/**
 * **The due moments, to the millisecond** (EXEC-SENT-1, D-1104; the plan's §2.4 item 4) — pure: what a row asks for in each
 * state, once each, and a count that never falls. That each is exactly one read of MetaTrader is the integration test's
 * (`settle-reads.integration.test.ts`). Red-proofs, this file alone: the count raised again for a moment already counted;
 * a moment a millisecond early; a settled end still counted; the cancel's bound of two taken out.
 */
const ACCOUNT = 'acc'
const REFUSED_AT = '2026-11-24T11:06:21.000Z'
const DECIDED_AT = '2026-11-24T11:08:00.000Z'
const order = (more: Partial<ExecutorOrder> = {}): ExecutorOrder => ({
  id: 'wrns80gb', account_id: ACCOUNT, plan_card_id: null, login: 53_270_668, status: 'REFUSED', refusal: 'SEND_FAILED', retcode: 10_031, risk_minor: 5_200,
  expires_broker: '2026-11-24T13:57:00', order_ticket: null, position_ticket: null, cancel_id: null, cancel_reason: null, cancel_refusal: null, cancel_retcode: null,
  cancel_try: null, part: null, part_of: null, doubt: null, settled_by: null, settled_at: null, cancel_at: null, cancel_price: null, cancel_when: null, expiry_kind: 'SPECIFIED',
  ended_broker: '2026-11-24T13:06:21', ended_cause: null, expires_at: '2026-11-24T11:57:00.000Z', replaces: null, last_ack_n: 1,
  created_at: '2026-11-24T11:05:14.000Z', updated_at: REFUSED_AT, ...more,
})
const decided = { doubt: 'SEND_FAILED', settled_by: 'OWNER', settled_at: DECIDED_AT, updated_at: DECIDED_AT } as const
const notPlaced = (more: Partial<ExecutorOrder> = {}): ExecutorOrder => order({ ...decided, ...more })
const adopted = (more: Partial<ExecutorOrder> = {}): ExecutorOrder =>
  order({ ...decided, settled_by: 'JOURNAL', status: 'PLACED', refusal: null, order_ticket: 'ORDER:405771851', ended_broker: null, ...more })
const END = Date.parse('2026-11-24T12:02:00.000Z') // its own end and the five minutes for its answer
const at = (iso: string, ms = 0): number => Date.parse(iso) + ms

/** The count after looking at the row at each moment in turn. */
const counted = (row: ExecutorOrder, moments: readonly number[], due = createDueReads()): number[] => moments.map((ms) => {
  due.look(ACCOUNT, [row], ms)
  return due.of(ACCOUNT)
})

describe('what each state asks for, once each', () => {
  it('a doubt: a minute after the EA’s answer — and nothing more, at its end or ever', () => {
    const minute = at(REFUSED_AT, SETTLE_ABSENT_AFTER_MS)
    expect(counted(order(), [at(REFUSED_AT), minute - 1, minute, minute, minute + 5_000, END, END + 86_400_000])).toEqual([0, 0, 1, 1, 1, 1, 1])
  })

  it('settled not placed: a minute, five minutes, and its order’s own end', () => {
    const [minute, five] = [at(DECIDED_AT, SETTLE_ABSENT_AFTER_MS), at(DECIDED_AT, LOOK_AGAIN_AFTER_MS)]
    expect(LOOK_AGAIN_AFTER_MS).toBe(300_000)
    expect(counted(notPlaced(), [at(DECIDED_AT), minute - 1, minute, five - 1, five, END - 1, END, END + 86_400_000])).toEqual([0, 0, 1, 1, 2, 2, 3, 3])
  })

  it('settled not placed after its order’s end: the decision’s own read was after it — a minute and five minutes only', () => {
    expect(counted(notPlaced({ settled_at: '2026-11-24T12:02:00.000Z' }), [END + SETTLE_ABSENT_AFTER_MS, END + 86_400_000])).toEqual([1, 2])
  })

  it('an adopted order: its own end; and 15 s after a cancel nobody answered', () => {
    expect(counted(adopted(), [at(DECIDED_AT, 300_000), END - 1, END, END + 1])).toEqual([0, 0, 1, 1])
    const cancelled = { cancel_id: 'c0000001', cancel_reason: 'OWNER', cancel_at: '2026-11-24T11:20:00.000Z' } as const
    const spent = at(cancelled.cancel_at, CANCEL_ANSWER_MS)
    expect(counted(adopted(cancelled), [spent - 1, spent, spent + 5_000, END])).toEqual([0, 1, 1, 2])
    expect(counted(adopted({ ...cancelled, cancel_refusal: 'SEND_FAILED', cancel_retcode: 10_031 }), [spent, END - 1])).toEqual([0, 0]) // refused: the order is there
  })

  it('a cancel of an adopted order asks at most twice, however often it is written again — and its end always asks', () => {
    const due = createDueReads()
    const cancelAt = (minute: number): string => `2026-11-24T11:${String(minute)}:00.000Z`
    for (const minute of [20, 21, 22, 23]) due.look(ACCOUNT, [adopted({ cancel_id: `c00000${String(minute)}`, cancel_reason: 'OWNER', cancel_at: cancelAt(minute) })], at(cancelAt(minute), CANCEL_ANSWER_MS))
    expect(due.of(ACCOUNT)).toBe(2)
    due.look(ACCOUNT, [adopted()], END)
    expect(due.of(ACCOUNT)).toBe(3)
  })

  it('a found end, a definite refusal and an order nobody doubted ask for nothing', () => {
    const late = [END + 86_400_000]
    expect(counted(adopted({ status: 'FILLED', position_ticket: 'POSITION:1', ended_broker: '2026-11-24T13:02:52' }), late)).toEqual([0])
    expect(counted(adopted({ status: 'EXPIRED', ended_broker: '2026-11-24T13:57:00' }), late)).toEqual([0])
    expect(counted(order({ retcode: 10_027 }), late)).toEqual([0])
    expect(counted(order({ status: 'PLACED', refusal: null, order_ticket: 'ORDER:1', ended_broker: null }), late)).toEqual([0])
  })
})

describe('the count', () => {
  it('is the account’s own, and never falls: a row settled adds nothing, and takes nothing back', () => {
    const due = createDueReads()
    expect(due.of(ACCOUNT)).toBe(0)
    due.look(ACCOUNT, [order()], at(REFUSED_AT, SETTLE_ABSENT_AFTER_MS))
    expect(due.of(ACCOUNT)).toBe(1)
    due.look(ACCOUNT, [], at(REFUSED_AT, SETTLE_ABSENT_AFTER_MS + 5_000))
    due.look('other', [order({ id: 'other001', account_id: 'other' })], at(REFUSED_AT, SETTLE_ABSENT_AFTER_MS))
    expect([due.of(ACCOUNT), due.of('other')]).toEqual([1, 1])
  })

  it('counts each row’s moments by themselves, and a clock stepped back counts none again', () => {
    const due = createDueReads()
    const minute = at(REFUSED_AT, SETTLE_ABSENT_AFTER_MS)
    due.look(ACCOUNT, [order(), order({ id: 'umb3jene' })], minute)
    expect(due.of(ACCOUNT)).toBe(2)
    due.look(ACCOUNT, [order()], minute - 60_000)
    due.look(ACCOUNT, [order()], minute)
    expect(due.of(ACCOUNT)).toBe(2)
  })
})
