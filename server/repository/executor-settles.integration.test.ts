import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { DEFINITE_REFUSALS } from '../../shared/executor/plan-orders.ts'
import type { Ack } from '../../shared/executor/protocol.ts'
import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import { makeAccount, makeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { countAccountChildren } from './account-child-counts.ts'
import { createAccount, deleteAccount } from './accounts.ts'
import { BY_OWNER } from './card-revisions.ts'
import { createCard } from './cards.ts'
import { applyAck, getExecutorOrder, insertExecutorOrder } from './executor-orders.ts'
import { countDoubtsInLife, followEnd, listAllSettlements, listSettleRows, overturn, putBackSettlement, settleFound, settleNotPlaced, type FoundOrder, type FoundWrite } from './executor-settles.ts'

/**
 * **The settlements' writes, one swap each** (EXEC-SENT-1, the plan's §2.5; D-1102) — on a migrated temp journal. Each
 * write changes its row only from exactly the state it was judged on, and keeps its decision beside it only when it did;
 * a swap that finds the row moved changes nothing and says so. Nothing calls them yet (EXEC-SENT-1's sessions 2 and 3).
 *
 * Red-proofs, this file alone (the plan's §7.3): 7 `settleFound` without `settled_by IS NULL` — "his and the journal's in
 * the same second" went red; 8 `followEnd` without `doubt IS NOT NULL`; 9 `followEnd` without `last_ack_n` (green on R1's REMOVED
 * case — the status alone refuses it — red on its PLACED case); 10 `overturn`
 * without `settled_at IS @wasAt` — each its case went red.
 */
let temp: TempDb
let accountId: string
let planId: string

const DEFINITE = DEFINITE_REFUSALS
const REFUSED_AT = '2026-11-24T11:06:21.000Z'
const AT = '2026-11-24T11:08:00.000Z'
const READ_AT = '2026-11-24T11:07:55.000Z'

const row = (id: string, more: Partial<ExecutorOrder> = {}): ExecutorOrder => insertExecutorOrder(temp.db, {
  id, account_id: accountId, plan_card_id: planId, login: 53_270_668, status: 'REFUSED', refusal: 'SEND_FAILED', retcode: 10_031, risk_minor: 5_200,
  expires_broker: '2026-11-24T13:57:00', order_ticket: null, position_ticket: null, cancel_id: null, cancel_reason: null, cancel_refusal: null,
  cancel_retcode: null, cancel_try: null, part: null, part_of: null, doubt: null, settled_by: null, settled_at: null, cancel_at: null, cancel_price: null, cancel_when: null,
  expiry_kind: 'SPECIFIED', ended_broker: '2026-11-24T13:06:21', ended_cause: null, expires_at: '2026-11-24T12:02:00.000Z', replaces: null,
  last_ack_n: 1, created_at: '2026-11-24T11:05:14.000Z', updated_at: REFUSED_AT, ...more,
})
const PLACED: FoundOrder = { status: 'PLACED', position: null, endedBroker: null }
const found = (id: string, more: Partial<Pick<FoundWrite, 'n' | 'at' | 'readAt' | 'from' | 'by' | 'ticket'>> = {}, shape: FoundOrder = PLACED): FoundWrite => ({
  id, n: 1, at: AT, readAt: READ_AT, from: 'SEND_FAILED', by: 'JOURNAL', ticket: 'ORDER:405771851', definite: DEFINITE, ...more, ...shape,
})
const decisions = (id: string): unknown[] => listAllSettlements(temp.db).filter((one) => one.order_id === id)
const ack = (more: Partial<Ack>): Ack => ({
  id: 'wrns80gb', status: 'REMOVED', at_broker: '2026-11-24T13:20:00', order: '405771851', position: null, type: null, price: null, sl: null, tp: null,
  lots: null, code: 10_009, reason: null, cause: null, ...more,
})

beforeEach(() => {
  temp = makeTempDb()
  accountId = createAccount(temp.db, makeAccount({ name: 'Alpari-Demo', mt5_account_number: 53_270_668 })).id
  planId = createCard(temp.db, makeCard(accountId, { kind: 'PLAN', body: 'Buy the 13:05 limit.' }), BY_OWNER).id
})

afterEach(() => {
  temp.cleanup()
})

describe('settleFound — a doubt found in MetaTrader', () => {
  it('becomes what MetaTrader shows, keeps its doubt, its code and its decider — and the decision, with what it replaced', () => {
    row('wrns80gb')
    expect(settleFound(temp.db, found('wrns80gb'))).toBe(true)
    expect(getExecutorOrder(temp.db, 'wrns80gb')).toMatchObject({
      status: 'PLACED', refusal: null, retcode: 10_031, order_ticket: 'ORDER:405771851', ended_broker: null, doubt: 'SEND_FAILED', settled_by: 'JOURNAL',
      settled_at: AT, updated_at: AT, last_ack_n: 1,
    })
    expect(decisions('wrns80gb')).toEqual([{
      order_id: 'wrns80gb', seq: 1, decided_by: 'JOURNAL', verdict: 'PLACED', order_ticket: 'ORDER:405771851', position_ticket: null, ended_broker: null,
      decided_at: AT, read_at: READ_AT, prior_status: 'REFUSED', prior_refusal: 'SEND_FAILED', prior_retcode: 10_031, prior_ended_broker: '2026-11-24T13:06:21',
    }])
  })

  it('FILLED by his word names its position and its end', () => {
    row('umb3jene')
    expect(settleFound(temp.db, found('umb3jene', { by: 'OWNER', readAt: null, ticket: 'ORDER:405769028' }, { status: 'FILLED', position: 'POSITION:405769028', endedBroker: '2026-11-24T13:02:52' }))).toBe(true)
    expect(getExecutorOrder(temp.db, 'umb3jene')).toMatchObject({ status: 'FILLED', position_ticket: 'POSITION:405769028', ended_broker: '2026-11-24T13:02:52', settled_by: 'OWNER' })
  })

  it('R2: his and the journal’s in the same second — the second changes nothing, writes no decision', () => {
    row('wrns80gb')
    expect(settleFound(temp.db, found('wrns80gb'))).toBe(true)
    expect(settleFound(temp.db, found('wrns80gb', { by: 'OWNER', readAt: null }))).toBe(false)
    expect(settleNotPlaced(temp.db, { id: 'wrns80gb', n: 1, at: AT, readAt: null, from: 'SEND_FAILED', by: 'OWNER', definite: DEFINITE })).toBe(false)
    expect(decisions('wrns80gb')).toHaveLength(1)
  })

  it('R2 after his «نیست»: a second word changes nothing, and a find goes only through the overturn', () => {
    row('umb3jene')
    const his = { id: 'umb3jene', n: 1, at: AT, readAt: null, from: 'SEND_FAILED', by: 'OWNER', definite: DEFINITE } as const
    expect(settleNotPlaced(temp.db, his)).toBe(true)
    expect(settleNotPlaced(temp.db, { ...his, by: 'JOURNAL', readAt: READ_AT })).toBe(false)
    expect(settleFound(temp.db, found('umb3jene'))).toBe(false)
    expect(getExecutorOrder(temp.db, 'umb3jene')).toMatchObject({ status: 'REFUSED', settled_by: 'OWNER', settled_at: AT })
    expect(decisions('umb3jene')).toHaveLength(1)
  })

  it('changes nothing on a row moved since, a refusal not judged, a definite refusal, or a ticket another row holds', () => {
    row('wrns80gb')
    expect(settleFound(temp.db, found('wrns80gb', { n: 2 }))).toBe(false) // an answer applied since
    expect(settleFound(temp.db, found('wrns80gb', { from: 'DUPLICATE_ID' }))).toBe(false)
    row('algo0001', { retcode: 10_027 }) // «Algo Trading» off: nothing was placed
    expect(settleFound(temp.db, found('algo0001'))).toBe(false)
    row('held0001', { status: 'EXPIRED', refusal: null, retcode: null, order_ticket: 'ORDER:405771851', last_ack_n: 2 })
    expect(settleFound(temp.db, found('wrns80gb'))).toBe(false) // the ticket is another row's
    row('nosl0001', { refusal: 'NO_SL', retcode: null })
    expect(settleFound(temp.db, found('nosl0001', { from: 'SEND_FAILED' }))).toBe(false)
    expect(listAllSettlements(temp.db)).toEqual([])
    expect(getExecutorOrder(temp.db, 'wrns80gb')).toMatchObject({ status: 'REFUSED', doubt: null, settled_by: null })
  })

  it('takes a ticket the same number holds on another login — numbers are per broker server', () => {
    row('wrns80gb')
    row('other001', { login: 10_000_001, status: 'EXPIRED', refusal: null, retcode: null, order_ticket: 'ORDER:405771851', last_ack_n: 2 })
    expect(settleFound(temp.db, found('wrns80gb'))).toBe(true)
  })

  it('a decision its table refuses — a clock stepped back before its read — rolls the swap back whole (N5)', () => {
    row('wrns80gb')
    expect(() => settleFound(temp.db, found('wrns80gb', { readAt: '2026-11-24T11:08:00.001Z' }))).toThrow(/executor_settlement_read_is_utc/)
    expect(getExecutorOrder(temp.db, 'wrns80gb')).toMatchObject({ status: 'REFUSED', doubt: null, settled_by: null, updated_at: REFUSED_AT })
    expect(listAllSettlements(temp.db)).toEqual([])
  })
})

describe('settleNotPlaced, overturn — and the decisions they keep', () => {
  const notPlaced = { id: 'wrns80gb', n: 1, at: AT, readAt: null, from: 'SEND_FAILED', by: 'OWNER', definite: DEFINITE } as const

  it('not placed keeps the EA’s words, settled', () => {
    row('wrns80gb')
    expect(settleNotPlaced(temp.db, notPlaced)).toBe(true)
    expect(getExecutorOrder(temp.db, 'wrns80gb')).toMatchObject({ status: 'REFUSED', refusal: 'SEND_FAILED', retcode: 10_031, doubt: 'SEND_FAILED', settled_by: 'OWNER', settled_at: AT })
    expect(decisions('wrns80gb')).toMatchObject([{ seq: 1, decided_by: 'OWNER', verdict: 'NOT_PLACED', order_ticket: null, read_at: null }])
  })

  it('a later read that shows the order turns it over — by the journal, onto exactly that decision, both kept', () => {
    row('wrns80gb')
    settleNotPlaced(temp.db, notPlaced)
    const later = { id: 'wrns80gb', n: 1, at: '2026-11-24T11:09:00.000Z', readAt: '2026-11-24T11:08:58.000Z', status: 'PLACED', ticket: 'ORDER:405771851', position: null, endedBroker: null } as const
    expect(overturn(temp.db, { ...later, was: { by: 'OWNER', at: '2026-11-24T11:07:59.000Z' } })).toBe(false) // another decision than the one it saw
    expect(overturn(temp.db, { ...later, was: { by: 'JOURNAL', at: AT } })).toBe(false)
    expect(overturn(temp.db, { ...later, was: { by: 'OWNER', at: AT } })).toBe(true)
    expect(getExecutorOrder(temp.db, 'wrns80gb')).toMatchObject({ status: 'PLACED', refusal: null, doubt: 'SEND_FAILED', settled_by: 'JOURNAL', settled_at: '2026-11-24T11:09:00.000Z' })
    expect(decisions('wrns80gb')).toMatchObject([
      { seq: 1, decided_by: 'OWNER', verdict: 'NOT_PLACED' },
      { seq: 2, decided_by: 'JOURNAL', verdict: 'PLACED', prior_status: 'REFUSED', prior_refusal: 'SEND_FAILED', read_at: '2026-11-24T11:08:58.000Z' },
    ])
  })
})

describe('followEnd — an adopted order followed to its end by its ticket', () => {
  const end = { id: 'wrns80gb', n: 1, at: '2026-11-24T12:00:00.000Z', readAt: '2026-11-24T11:59:58.000Z', ticket: 'ORDER:405771851', status: 'EXPIRED', position: null, endedBroker: '2026-11-24T13:57:00' } as const

  it('ends it as MetaTrader did — his P-VY1FE, expired 13:57 — with its decision after the find', () => {
    row('wrns80gb')
    settleFound(temp.db, found('wrns80gb'))
    expect(followEnd(temp.db, end)).toBe(true)
    expect(getExecutorOrder(temp.db, 'wrns80gb')).toMatchObject({ status: 'EXPIRED', ended_broker: '2026-11-24T13:57:00', order_ticket: 'ORDER:405771851', doubt: 'SEND_FAILED' })
    expect(decisions('wrns80gb')).toMatchObject([{ seq: 1, verdict: 'PLACED' }, { seq: 2, verdict: 'EXPIRED', prior_status: 'PLACED', prior_refusal: null, prior_ended_broker: null }])
  })

  it('never touches an order with no doubt behind it, nor one an EA answer moved meanwhile (R1)', () => {
    row('plain001', { status: 'PLACED', refusal: null, retcode: 10_009, order_ticket: 'ORDER:405771851', ended_broker: null })
    expect(followEnd(temp.db, { ...end, id: 'plain001' })).toBe(false)
    row('wrns80gb')
    settleFound(temp.db, found('wrns80gb', { ticket: 'ORDER:405771852' }))
    expect(applyAck(temp.db, 'wrns80gb', 2, ack({ order: '405771852' }), '2026-11-24T11:59:59.000Z')).toBe(true) // the EA's REMOVED first
    expect(followEnd(temp.db, { ...end, ticket: 'ORDER:405771852' })).toBe(false)
    expect(getExecutorOrder(temp.db, 'wrns80gb')).toMatchObject({ status: 'REMOVED', last_ack_n: 2 })
  })

  it('R1, the answer’s own number: one applied since that left the order PLACED still makes the follow judged before it change nothing', () => {
    row('adpt0001')
    settleFound(temp.db, found('adpt0001', { ticket: 'ORDER:405771853' }))
    expect(applyAck(temp.db, 'adpt0001', 2, ack({ id: 'adpt0001', status: 'PLACED', order: '405771853' }), '2026-11-24T11:59:00.000Z')).toBe(true)
    expect(followEnd(temp.db, { ...end, id: 'adpt0001', ticket: 'ORDER:405771853' })).toBe(false) // judged on n = 1
    expect(followEnd(temp.db, { ...end, id: 'adpt0001', ticket: 'ORDER:405771853', n: 2 })).toBe(true)
  })
})

describe('the EA’s answers onto a found order (data-integrity-reviewer’s notes on the DDL)', () => {
  it('R8: a cancel’s REMOVED as its answer 2 applies — the doubt’s code then lives on in its decision', () => {
    row('wrns80gb')
    settleFound(temp.db, found('wrns80gb'))
    expect(applyAck(temp.db, 'wrns80gb', 2, ack({}), '2026-11-24T11:20:00.000Z')).toBe(true)
    expect(getExecutorOrder(temp.db, 'wrns80gb')).toMatchObject({ status: 'REMOVED', retcode: 10_009, doubt: 'SEND_FAILED', settled_by: 'JOURNAL' })
    expect(decisions('wrns80gb')).toMatchObject([{ prior_retcode: 10_031 }])
  })

  it('a REFUSED answer at n ≥ 2 — no EA 1.02 path writes one — is refused by the table, the row left as it was (minor 3)', () => {
    row('wrns80gb')
    settleFound(temp.db, found('wrns80gb'))
    expect(() => applyAck(temp.db, 'wrns80gb', 2, ack({ status: 'REFUSED', reason: 'SEND_FAILED', order: null, code: 10_031 }), '2026-11-24T11:20:00.000Z')).toThrow(/never a doubt again/)
    expect(getExecutorOrder(temp.db, 'wrns80gb')).toMatchObject({ status: 'PLACED', last_ack_n: 1 })
  })
})

describe('the reads', () => {
  it('listSettleRows: every unsettled doubt, every not-placed row, every adopted order still PLACED — nothing else', () => {
    row('dbt00001')
    row('dupl0001', { refusal: 'DUPLICATE_ID', retcode: null })
    row('nopl0001')
    settleNotPlaced(temp.db, { id: 'nopl0001', n: 1, at: AT, readAt: null, from: 'SEND_FAILED', by: 'OWNER', definite: DEFINITE })
    row('adpt0001')
    settleFound(temp.db, found('adpt0001', { ticket: 'ORDER:1' }))
    row('fill0001')
    settleFound(temp.db, found('fill0001', { ticket: 'ORDER:2' }, { status: 'FILLED', position: 'POSITION:2', endedBroker: '2026-11-24T13:02:52' }))
    row('algo0001', { retcode: 10_027 })
    row('plcd0001', { status: 'PLACED', refusal: null, retcode: 10_009, order_ticket: 'ORDER:3', ended_broker: null })
    expect(listSettleRows(temp.db, accountId, DEFINITE).map((one) => one.id)).toEqual(['adpt0001', 'dbt00001', 'dupl0001', 'nopl0001'].sort((a, b) => a.localeCompare(b)))
  })

  it('countDoubtsInLife: an unsettled doubt inside its order’s window, not past it, not settled', () => {
    row('dbt00001')
    row('dbt00002', { expires_at: null, created_at: '2026-11-24T09:00:00.000Z', updated_at: '2026-11-24T09:01:00.000Z' }) // before 0078: 65 min
    row('nopl0001')
    settleNotPlaced(temp.db, { id: 'nopl0001', n: 1, at: AT, readAt: null, from: 'SEND_FAILED', by: 'OWNER', definite: DEFINITE })
    expect(countDoubtsInLife(temp.db, accountId, '2026-11-24T12:06:59.000Z', DEFINITE)).toBe(1) // 12:02 + 5 min grace
    expect(countDoubtsInLife(temp.db, accountId, '2026-11-24T12:07:00.000Z', DEFINITE)).toBe(0)
    expect(countDoubtsInLife(temp.db, accountId, '2026-11-24T10:04:59.000Z', DEFINITE)).toBe(2)
  })

  it('the account’s delete names its decisions and takes them with its orders, by cascade (rule 6)', () => {
    row('wrns80gb')
    settleNotPlaced(temp.db, { id: 'wrns80gb', n: 1, at: AT, readAt: null, from: 'SEND_FAILED', by: 'OWNER', definite: DEFINITE })
    expect(countAccountChildren(temp.db, accountId)).toMatchObject({ executor_orders: 1, settlements: 1, live_orders: 0 })
    expect(deleteAccount(temp.db, temp.mediaRoot, accountId)).toMatchObject({ executor_orders: 1, settlements: 1 })
    expect(listAllSettlements(temp.db)).toEqual([])
  })

  it('a backup’s decisions go back as they were', () => {
    row('wrns80gb')
    settleNotPlaced(temp.db, { id: 'wrns80gb', n: 1, at: AT, readAt: null, from: 'SEND_FAILED', by: 'OWNER', definite: DEFINITE })
    const [kept] = listAllSettlements(temp.db)
    if (kept === undefined) throw new Error('no decision kept')
    expect(() => { putBackSettlement(temp.db, kept) }).toThrow(/a decision is never replaced/)
    putBackSettlement(temp.db, { ...kept, seq: 2 })
    expect(listAllSettlements(temp.db).map((one) => one.seq)).toEqual([1, 2])
  })
})
