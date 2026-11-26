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

  /**
   * **The executor's mark, from a connector before it and from one after** (EXEC-SENT-1, D-1101). The shape is strict,
   * so an unknown key would make the whole reading unreadable: the older answer (no mark) must still parse, and keep
   * the keys ABSENT — absence is what says "not read", never an empty comment. Red-proof, this file alone: `magic`
   * made required — the first case went red.
   */
  it('reads an order with no mark, as a connector before 2026-11-26 answers', () => {
    if (BUY_STOP === undefined) throw new Error('the fixture has no Buy Stop')
    expect('magic' in BUY_STOP).toBe(false)
    const parsed = DayOrderSchema.parse(BUY_STOP)
    expect('magic' in parsed || 'comment' in parsed).toBe(false)
  })

  it('reads the executor’s mark, his hand order’s, and a magic JSON cannot carry exactly', () => {
    expect(DayOrderSchema.parse({ ...BUY_STOP, magic: 26_102_201, comment: 'H#umb3jene' })).toMatchObject({ magic: 26_102_201, comment: 'H#umb3jene' })
    expect(DayOrderSchema.parse({ ...BUY_STOP, magic: 0, comment: '' })).toMatchObject({ magic: 0, comment: '' })
    expect(DayOrderSchema.parse({ ...BUY_STOP, magic: null, comment: 'another EA' }).magic).toBeNull()
  })

  it.each([
    ['a rounded magic — above 2^53 − 1 the connector says null', { magic: 2 ** 53 }],
    ['a negative magic', { magic: -1 }],
    ['a fractional magic', { magic: 1.5 }],
    ['a comment past the wire’s 64', { comment: 'x'.repeat(65) }],
    ['a comment that is not text', { comment: 26_102_201 }],
  ])('refuses %s', (_label, change) => {
    expect(DayOrderSchema.safeParse({ ...BUY_STOP, ...change }).success).toBe(false)
  })

  it('names a refused symbol rather than pricing it', () => {
    const refusal = { ticket: 'ORDER:1', symbol: 'GBPJPY', reason: 'symbol-unreadable', detail: '' }
    expect(DayOrderRefusalSchema.parse(refusal)).toEqual(refusal)
    expect(DayOrderRefusalSchema.safeParse({ ...refusal, reason: 'guessed' }).success).toBe(false)
  })
})
