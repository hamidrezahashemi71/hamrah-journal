import { describe, expect, it } from 'vitest'

import { commentOf } from './executor/settle.ts'
import { orderPairsOf, unansweredHalves, type LedgerPair } from './order-halves.ts'

/**
 * **Which two orders are one send's halves** (PLAN-PARTS-2, D-1241). Red-proof, this file alone: the order's own mark not read.
 */
const pair = (first: string | null, second: string | null): LedgerPair => ({ first: { id: 'a0000001', order_ticket: first }, second: { id: 'a0000002', order_ticket: second } })
const ORDERS = [{ ticket: 'ORDER:71', comment: commentOf('a0000001') }, { ticket: 'ORDER:72', comment: commentOf('a0000002') }, { ticket: 'ORDER:73', comment: 'by hand' }, { ticket: 'ORDER:74' }]

describe('the halves’ order numbers', () => {
  it('are the ledger’s, half 2 naming half 1', () => {
    expect([...orderPairsOf([pair('ORDER:71', 'ORDER:72')], [])]).toEqual([[72, 71]])
  })

  it('are read from the orders’ own marks before the EA’s answers are — one of them, or both', () => {
    expect([...orderPairsOf([pair(null, null)], ORDERS)]).toEqual([[72, 71]])
    expect([...orderPairsOf([pair('ORDER:71', null)], ORDERS)]).toEqual([[72, 71]])
  })

  it('the marks of a half not answered yet are the EA’s own', () => {
    expect([...unansweredHalves([pair('ORDER:71', null)])]).toEqual([commentOf('a0000002')])
  })

  it('are no pair while one half has no order: refused, or not placed yet', () => {
    expect(orderPairsOf([pair('ORDER:71', null)], []).size).toBe(0)
    expect(orderPairsOf([], ORDERS).size).toBe(0)
  })
})
