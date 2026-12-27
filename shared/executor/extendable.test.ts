import { describe, expect, it } from 'vitest'

import { brokerStampIso, brokerUnixOfStamp } from '../broker-clock.ts'
import type { ExecutorOrder } from '../schemas/executor-order.ts'
import { proposedEnd, whyNotExtendable, type ExtendFacts } from './extendable.ts'

/**
 * **May an expired plan be extended?** (SCAN-2, D-1268) — each condition alone, on a plan that may, so no two cases hold one another up.
 * Red-proofed against this file alone: «تمدید…» offered after a structural cancel's touch.
 */
const ORDER: ExecutorOrder = {
  id: 'half0001', account_id: 'a', plan_card_id: 'p', login: 96_440, status: 'EXPIRED', refusal: null, retcode: null, risk_minor: 5_200,
  expires_broker: '2026-10-12T13:00:00', order_ticket: 'ORDER:1', position_ticket: null, cancel_id: null, cancel_reason: null, cancel_refusal: null, cancel_retcode: null, cancel_try: null,
  part: null, part_of: null, doubt: null, settled_by: null, settled_at: null, cancel_at: null, cancel_price: null, cancel_when: null, expiry_kind: 'SPECIFIED',
  ended_broker: '2026-10-12T13:00:00', ended_cause: null, expires_at: '2026-10-12T10:00:00.000Z', replaces: null, last_ack_n: 2,
  created_at: '2026-10-12T09:15:00.000Z', updated_at: '2026-10-12T10:00:01.000Z',
}
const NOW = brokerUnixOfStamp('2026-10-12T13:10:00')
const MAY: ExtendFacts = {
  plan: { deleted_at: null, mt5_ticket: null, missed_at: null, structural_cancel_price_scaled: 414_500 },
  closure: 'EXPIRED', recorded: false, heldByHand: false, otherFilled: false, touchedLevel: null, orders: [ORDER], brokerNow: NOW,
}
const ONE: ExecutorOrder = { ...ORDER, part: 1 }
const TWO: ExecutorOrder = { ...ORDER, id: 'half0002', order_ticket: 'ORDER:2', part: 2, part_of: ONE.id }

describe('an expired plan may be extended', () => {
  it('closed by its time, or still open in its fifteen minutes; one order or both halves', () => {
    expect(whyNotExtendable(MAY)).toBeNull()
    expect(whyNotExtendable({ ...MAY, closure: null })).toBeNull()
    expect(whyNotExtendable({ ...MAY, orders: [TWO, ONE] })).toBeNull()
  })

  it('a touch of a level he has replaced since is history', () => {
    expect(whyNotExtendable({ ...MAY, touchedLevel: 414_400 })).toBeNull()
  })

  it.each<readonly [string, Partial<ExtendFacts>, string]>([
    ['deleted', { plan: { ...MAY.plan, deleted_at: '2026-10-12T10:00:00.000Z' } }, 'not-a-live-plan'],
    ['closed by the broker', { closure: 'BROKER' }, 'broker'],
    ['holding an order of MetaTrader’s own', { plan: { ...MAY.plan, mt5_ticket: 'ORDER:9' } }, 'broker'],
    ['marked missed', { plan: { ...MAY.plan, missed_at: '2026-10-12T10:00:00.000Z' } }, 'missed'],
    ['a trade recorded from it', { recorded: true }, 'recorded'],
    ['he put it aside', { closure: 'WITHDRAWN' }, 'withdrawn'],
    ['an order of his own hand stands for it', { heldByHand: true }, 'by-hand'],
    ['an either/or alternative of it filled', { otherFilled: true }, 'other-filled'],
    ['closed by its structural cancel', { closure: 'STRUCTURAL' }, 'structural'],
    ['its structural cancel touched', { touchedLevel: 414_500 }, 'structural'],
    ['never sent', { orders: [] }, 'never-sent'],
    ['one half filled', { orders: [{ ...TWO, status: 'FILLED', position_ticket: 'POSITION:1' }, ONE] }, 'filled'],
    ['an earlier send filled', { orders: [ORDER, { ...ORDER, id: 'older001', status: 'FILLED', created_at: '2026-10-12T08:00:00.000Z' }] }, 'filled'],
    ['one half still waiting', { orders: [{ ...TWO, status: 'PLACED' }, ONE] }, 'live'],
    ['a cancel written on it', { orders: [{ ...ORDER, cancel_id: 'c0ffee01', cancel_reason: 'OWNER' }] }, 'cancelled'],
    ['removed', { orders: [{ ...ORDER, status: 'REMOVED' }] }, 'not-expired'],
    ['one half refused', { orders: [{ ...TWO, status: 'REFUSED', refusal: 'MAX_PENDINGS' }, ONE] }, 'not-expired'],
    ['of another broker day', { brokerNow: NOW + 86_400 }, 'not-today'],
  ])('not when %s', (_name, facts, why) => {
    expect(whyNotExtendable({ ...MAY, ...facts })).toBe(why)
  })
})

describe('the time the box opens on', () => {
  const clock = (unix: number | null): string | null => (unix === null ? null : brokerStampIso(unix).slice(11, 16))

  it('as far from now as the old end was from its send', () => {
    expect(clock(proposedEnd(ORDER, NOW))).toBe('13:55') // 45 minutes
  })

  it('an hour for an order that kept no end; never past the day’s last minute for an order; none when the day has no room', () => {
    expect(clock(proposedEnd({ ...ORDER, expires_at: null }, NOW))).toBe('14:10')
    const late = proposedEnd(ORDER, brokerUnixOfStamp('2026-10-12T23:20:00'))
    expect(late).not.toBeNull()
    expect(late ?? 0).toBeLessThan(brokerUnixOfStamp('2026-10-13T00:00:00'))
    expect(late ?? 0).toBeLessThan(brokerUnixOfStamp('2026-10-12T23:20:00') + 45 * 60)
    expect(proposedEnd(ORDER, brokerUnixOfStamp('2026-10-12T23:59:30'))).toBeNull()
  })
})
