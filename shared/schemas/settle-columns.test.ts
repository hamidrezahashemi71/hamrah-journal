import { describe, expect, it } from 'vitest'

import { ExecutorOrderSchema } from './executor-order.ts'
import { ExecutorSettlementSchema } from './executor-settlement.ts'

/**
 * **0086's rules, as the schemas hold them** (EXEC-SENT-1, D-1102) — every CHECK clause of the three ledger columns and of
 * `executor_settlements`, mirrored so a backup the table would refuse is refused before a restore touches anything (as
 * 0083's and 0085's are). The table's own refusals are `migrate-exec-sent1.integration.test.ts`'s. Red-proofed against
 * this file alone: the found branch's ticket clause taken out; the settlement's "an adopted order only ends" taken out.
 */
const DOUBT = {
  id: 'wrns80gb', account_id: '00000000-0000-4000-8000-000000000001', plan_card_id: '00000000-0000-4000-8000-000000000002', login: 53_270_668,
  status: 'REFUSED', refusal: 'SEND_FAILED', retcode: 10_031, risk_minor: 5_200, expires_broker: '2026-11-24T13:57:00', order_ticket: null,
  position_ticket: null, cancel_id: null, cancel_reason: null, cancel_refusal: null, ended_broker: '2026-11-24T13:06:21', last_ack_n: 1,
  created_at: '2026-11-24T11:05:14.000Z', updated_at: '2026-11-24T11:06:21.000Z',
}
const AT = '2026-11-24T11:08:00.000Z'
const NOT_PLACED = { ...DOUBT, doubt: 'SEND_FAILED', settled_by: 'JOURNAL', settled_at: AT }
const FOUND = { ...DOUBT, status: 'PLACED', refusal: null, order_ticket: 'ORDER:405771851', ended_broker: null, doubt: 'SEND_FAILED', settled_by: 'OWNER', settled_at: AT }
const ok = (row: unknown): boolean => ExecutorOrderSchema.safeParse(row).success

describe('the ledger’s three columns', () => {
  it('default to null — a backup from before 0086 restores unsettled, as it was', () => {
    expect(ExecutorOrderSchema.parse(DOUBT)).toMatchObject({ doubt: null, settled_by: null, settled_at: null })
  })

  it('take not placed and every found status', () => {
    expect(ok(NOT_PLACED)).toBe(true)
    expect(ok({ ...NOT_PLACED, refusal: 'DUPLICATE_ID', retcode: null, doubt: 'DUPLICATE_ID' })).toBe(true)
    expect(ok(FOUND)).toBe(true)
    expect(ok({ ...FOUND, status: 'FILLED', position_ticket: 'POSITION:405771851', ended_broker: '2026-11-24T13:20:07' })).toBe(true)
    for (const status of ['EXPIRED', 'REMOVED']) expect(ok({ ...FOUND, status, ended_broker: '2026-11-24T13:57:00' }), status).toBe(true)
  })

  it('refuse a doubt that is not the row’s own unclear refusal, or a found row with a refusal or no ticket', () => {
    expect(ok({ ...NOT_PLACED, doubt: 'DUPLICATE_ID' })).toBe(false)
    expect(ok({ ...NOT_PLACED, refusal: 'NO_SL', doubt: 'NO_SL' })).toBe(false)
    expect(ok({ ...FOUND, order_ticket: null })).toBe(false)
    expect(ok({ ...FOUND, status: 'WOULD_PLACE' })).toBe(false)
    expect(ok({ ...FOUND, status: 'SENT' })).toBe(false)
  })

  it('keep the doubt, its decider and its moment together; the moment never before the order', () => {
    expect(ok({ ...DOUBT, doubt: 'SEND_FAILED' })).toBe(false)
    expect(ok({ ...DOUBT, settled_by: 'OWNER', settled_at: AT })).toBe(false)
    expect(ok({ ...NOT_PLACED, settled_at: null })).toBe(false)
    expect(ok({ ...NOT_PLACED, settled_by: 'HIM' })).toBe(false)
    expect(ok({ ...NOT_PLACED, settled_at: '2026-11-24T11:05:13.999Z' })).toBe(false)
    expect(ok({ ...NOT_PLACED, settled_at: '2026-11-24T14:38:00+03:30' })).toBe(false)
  })
})

const DECISION = {
  order_id: 'wrns80gb', seq: 1, decided_by: 'JOURNAL', verdict: 'NOT_PLACED', order_ticket: null, position_ticket: null, ended_broker: null,
  decided_at: AT, read_at: '2026-11-24T11:07:30.000Z', prior_status: 'REFUSED', prior_refusal: 'SEND_FAILED', prior_retcode: 10_031,
  prior_ended_broker: '2026-11-24T13:06:21',
}
const fits = (row: unknown): boolean => ExecutorSettlementSchema.safeParse(row).success

describe('a decision (executor_settlements)', () => {
  it('takes not placed, a find by either, an adopted order’s end', () => {
    expect(fits(DECISION)).toBe(true)
    expect(fits({ ...DECISION, decided_by: 'OWNER', read_at: null, verdict: 'FILLED', order_ticket: 'ORDER:1', position_ticket: 'POSITION:1', ended_broker: '2026-11-24T13:02:52' })).toBe(true)
    expect(fits({ ...DECISION, seq: 3, verdict: 'EXPIRED', order_ticket: 'ORDER:1', ended_broker: '2026-11-24T13:57:00', prior_status: 'PLACED', prior_refusal: null, prior_ended_broker: null })).toBe(true)
  })

  it.each([
    ['not placed naming an order', { order_ticket: 'ORDER:1' }],
    ['found naming none', { verdict: 'PLACED' }],
    ['a fill with no position', { verdict: 'FILLED', order_ticket: 'ORDER:1', ended_broker: '2026-11-24T13:02:52' }],
    ['a position on what is no fill', { verdict: 'PLACED', order_ticket: 'ORDER:1', position_ticket: 'POSITION:1' }],
    ['an end with no moment', { verdict: 'EXPIRED', order_ticket: 'ORDER:1' }],
    ['a moment on what is no end', { verdict: 'PLACED', order_ticket: 'ORDER:1', ended_broker: '2026-11-24T13:02:52' }],
    ['the journal naming no read', { read_at: null }],
    ['a read after the decision', { read_at: '2026-11-24T11:08:00.001Z' }],
    ['a doubt with no refusal kept', { prior_refusal: null }],
    ['an adopted order that does not end', { prior_status: 'PLACED', prior_refusal: null }],
    ['his word on an adopted order', { prior_status: 'PLACED', prior_refusal: null, decided_by: 'OWNER', verdict: 'EXPIRED', order_ticket: 'ORDER:1', ended_broker: '2026-11-24T13:57:00' }],
    ['a number below 1', { seq: 0 }],
    ['a ticket that is not an order', { verdict: 'PLACED', order_ticket: 'ORDER:0' }],
    ['a key the table does not have', { reason: 'x' }],
  ])('refuses %s', (_label, change) => {
    expect(fits({ ...DECISION, ...change })).toBe(false)
  })
})
