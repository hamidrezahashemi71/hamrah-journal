import { describe, expect, it } from 'vitest'

import { areHalves, lotsOfOrder, newestSendOf, risksOfSends } from './order-pairs.ts'

/** **The halves of one send, from the orders** (PLAN-PARTS-2, D-1238, D-1239). `ordersOf`'s order: newest first, half 2 before half 1. */
const order = (id: string, part_of: string | null = null, risk_minor = 0) => ({ id, part_of, risk_minor })
const [ONE, TWO, OLD1, OLD2, WHOLE] = [order('aaaa0001', null, 501), order('bbbb0002', 'aaaa0001', 334), order('cccc0003', null, 10), order('dddd0004', 'cccc0003', 20), order('eeee0005', null, 7)]

describe('a plan’s newest send', () => {
  it('is both halves, half 1 first, whichever is listed first — and everything before it apart', () => {
    expect(newestSendOf([TWO, ONE, OLD2, OLD1, WHOLE])).toEqual({ send: [ONE, TWO], earlier: [OLD2, OLD1, WHOLE] })
    expect(newestSendOf([ONE, TWO])).toEqual({ send: [ONE, TWO], earlier: [] })
  })

  it('is the one order of a one-target send, and nothing for a plan never sent', () => {
    expect(newestSendOf([WHOLE, TWO, ONE])).toEqual({ send: [WHOLE], earlier: [TWO, ONE] })
    expect(newestSendOf([])).toEqual({ send: [], earlier: [] })
  })
})

describe('what a pair is', () => {
  it('two orders one of which names the other — never two halves of two sends', () => {
    expect([areHalves(ONE, TWO), areHalves(TWO, ONE), areHalves(ONE, OLD2), areHalves(TWO, OLD2), areHalves(ONE, WHOLE)]).toEqual([true, true, false, false, false])
  })

  it('risks its halves’ sum, once', () => {
    expect(risksOfSends([TWO, ONE, WHOLE])).toEqual([835, 7])
    expect(risksOfSends([TWO]), 'half 1 has ended').toEqual([334])
  })

  it('names each half by its own lots, and nothing once the plan says one target', () => {
    const plan = { volume_lots_hundredths: 5, part1_lots_hundredths: 3 }
    expect([lotsOfOrder(plan, 1), lotsOfOrder(plan, 2), lotsOfOrder(plan, null)]).toEqual([3, 2, 5])
    expect([lotsOfOrder({ ...plan, part1_lots_hundredths: null }, 1), lotsOfOrder({ ...plan, part1_lots_hundredths: null }, 2)]).toEqual([null, null])
  })
})
