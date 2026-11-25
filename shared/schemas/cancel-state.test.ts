import { describe, expect, it } from 'vitest'

import { CANCEL_ANSWER_MS, cancelStateOf, ExecutorOrderSchema, isSpent } from './executor-order.ts'

/**
 * **Where a row's cancel stands, for his press** (EXEC-CANCEL-1, D-1087): none, open for `CANCEL_ANSWER_MS`, refused at
 * once, unanswered at the bound — and a cancel from before 0073, with no moment, past any bound. And the row's rules of
 * 0083 — a code only beside a SEND_FAILED — and 0085: a try only on the journal's own cancel, with its id and moment. Red-proofed against this file alone: the bound at `Infinity`.
 */
const CANCEL_AT = '2026-11-23T08:56:14.441Z'
const AT = Date.parse(CANCEL_AT)
const cancel = (over: { cancel_id?: string | null; cancel_at?: string | null; cancel_refusal?: 'SEND_FAILED' | 'STALE' | null } = {}) =>
  ({ cancel_id: 'dis3h3h1', cancel_at: CANCEL_AT, cancel_refusal: null, ...over })

describe('a cancel’s state', () => {
  it('none, open, refused, unanswered', () => {
    expect(cancelStateOf(cancel({ cancel_id: null, cancel_at: null }), AT)).toBe('none')
    expect(cancelStateOf(cancel(), AT)).toBe('open')
    expect(cancelStateOf(cancel(), AT + CANCEL_ANSWER_MS - 1)).toBe('open')
    expect(cancelStateOf(cancel(), AT + CANCEL_ANSWER_MS)).toBe('unanswered')
    expect(cancelStateOf(cancel({ cancel_refusal: 'SEND_FAILED' }), AT)).toBe('refused')
    expect(cancelStateOf(cancel({ cancel_at: null }), AT)).toBe('unanswered')
  })

  it('refused and unanswered are spent — he may press again; none and open are not', () => {
    expect([isSpent('none'), isSpent('open'), isSpent('refused'), isSpent('unanswered')]).toEqual([false, false, true, true])
  })

  it('is seconds, as he ruled — shorter than the EA’s 30-s STALE', () => {
    expect(CANCEL_ANSWER_MS).toBe(15_000)
  })
})

describe('the row’s rules of 0083 and 0085', () => {
  const ROW = {
    id: 'cceprjhf', account_id: '11111111-1111-4111-8111-000000000001', plan_card_id: null, login: 53_270_668, status: 'PLACED', refusal: null, retcode: null,
    risk_minor: 5_200, expires_broker: '2026-11-23T11:53:56', order_ticket: 'ORDER:405048097', position_ticket: null, cancel_id: 'dis3h3h1',
    cancel_reason: 'OWNER', cancel_refusal: 'SEND_FAILED', cancel_at: CANCEL_AT, cancel_retcode: 10_031, last_ack_n: 1,
    created_at: '2026-11-23T08:53:57.000Z', updated_at: '2026-11-23T08:56:21.000Z',
  }

  it('takes a code beside a SEND_FAILED, and defaults to none for a row from before 0083', () => {
    expect(ExecutorOrderSchema.safeParse(ROW).success).toBe(true)
    const before = Object.fromEntries(Object.entries(ROW).filter(([key]) => key !== 'cancel_retcode'))
    expect(ExecutorOrderSchema.parse({ ...before, cancel_refusal: null }).cancel_retcode).toBeNull()
  })

  it('refuses a code beside another refusal, with no refusal, or out of range', () => {
    expect(ExecutorOrderSchema.safeParse({ ...ROW, cancel_refusal: 'STALE' }).success).toBe(false)
    expect(ExecutorOrderSchema.safeParse({ ...ROW, cancel_refusal: null }).success).toBe(false)
    expect(ExecutorOrderSchema.safeParse({ ...ROW, cancel_retcode: 0 }).success).toBe(false)
    expect(ExecutorOrderSchema.safeParse({ ...ROW, cancel_retcode: 2_147_483_648 }).success).toBe(false)
  })

  // 0085 (EXEC-CANCEL-2, D-1100): every clause of `executor_cancel_try_is_the_journals_retry`.
  const JOURNAL = { ...ROW, cancel_reason: 'PLAN_CLOSED' }

  it('takes a try from 2 to 4 on the journal’s own cancel, and defaults to none for a row from before 0085', () => {
    for (const cancel_try of [2, 4]) expect(ExecutorOrderSchema.safeParse({ ...JOURNAL, cancel_try }).success).toBe(true)
    expect(ExecutorOrderSchema.parse(ROW).cancel_try).toBeNull()
  })

  it('refuses a try on his own cancel, with no cancel, with no moment, and 1, 5 or 2.5', () => {
    expect(ExecutorOrderSchema.safeParse({ ...ROW, cancel_try: 2 }).success).toBe(false) // OWNER
    const none = { ...JOURNAL, cancel_id: null, cancel_reason: null, cancel_refusal: null, cancel_retcode: null, cancel_at: null }
    expect(ExecutorOrderSchema.safeParse(none).success).toBe(true)
    expect(ExecutorOrderSchema.safeParse({ ...none, cancel_try: 2 }).success).toBe(false)
    expect(ExecutorOrderSchema.safeParse({ ...JOURNAL, cancel_at: null, cancel_try: 2 }).success).toBe(false)
    for (const cancel_try of [1, 5, 2.5]) expect(ExecutorOrderSchema.safeParse({ ...JOURNAL, cancel_try }).success).toBe(false)
  })
})
