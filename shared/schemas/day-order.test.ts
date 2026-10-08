import { describe, expect, it } from 'vitest'

import { DEALS } from '../../server/test-support/deals-snapshot.ts'
import { DayOrderRefusalSchema, DayOrderSchema } from './day-order.ts'

/** The day read's order shape (23A), against his own cancelled Buy Stop of 2026-10-06. */

const BUY_STOP = DEALS.orders[2]

describe('a day order', () => {
  it('accepts the connector’s answer for the Buy Stop he cancelled', () => {
    expect(DayOrderSchema.parse(BUY_STOP)).toMatchObject({ placed_type: 'BUY_STOP', state: 'CANCELED' })
  })

  it.each([
    ['a ticket outside ORDER:', { ticket: 'POSITION:385836186' }],
    ['a state word MetaTrader does not have', { state: 'CANCELLED' }],
    ['a zero setup stamp — absent is null, and setup is never absent', { setup_unix: 0 }],
    ['a zero done stamp — an active order is null, not 0', { done_unix: 0 }],
    ['a field the owner did not rule in', { price_stoplimit: 419_597 }],
  ])('refuses %s', (_label, change) => {
    expect(DayOrderSchema.safeParse({ ...BUY_STOP, ...change }).success).toBe(false)
  })

  it('names a refused symbol rather than pricing it', () => {
    const refusal = { ticket: 'ORDER:1', symbol: 'GBPJPY', reason: 'symbol-unreadable', detail: '' }
    expect(DayOrderRefusalSchema.parse(refusal)).toEqual(refusal)
    expect(DayOrderRefusalSchema.safeParse({ ...refusal, reason: 'guessed' }).success).toBe(false)
  })
})
