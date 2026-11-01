import { describe, expect, it } from 'vitest'

import { m5FromM1, settledM5FromM1, type OhlcBar } from './bars.ts'

/**
 * **`settledM5FromM1` — an M5 bucket is over once the market has printed after it** (R4 without a clock, D-860; the
 * M1 rule `settledOnly` carried to M5, D-859). Red-proof, run against this file alone: `<` for `≤` at the bucket's end,
 * and the clock-based `m5FromM1` swapped in — each turned a case below red.
 */
const T0 = Date.UTC(2026, 9, 9, 11, 0) / 1000
const bar = (minute: number, price: number): OhlcBar => ({ time: T0 + minute * 60, open: price, high: price + 2, low: price - 2, close: price + 1 })

describe('settledM5FromM1', () => {
  const first = [bar(0, 100), bar(1, 101), bar(2, 102), bar(3, 103), bar(4, 104)]

  it('keeps a bucket once a bar opens at its end — the first, open, highest, lowest, last of its bars', () => {
    expect(settledM5FromM1([...first, bar(5, 110)])).toEqual([{ time: T0, open: 100, high: 106, low: 98, close: 105 }])
  })

  it('drops the bucket the last bar read is in: it may still be forming, whatever the clock says', () => {
    expect(settledM5FromM1(first)).toEqual([])
    expect(m5FromM1(first, T0 + 3600)).toHaveLength(1) // the clock's answer, which R4 must not trust here
  })

  it('a bucket with missing minutes is over once a later bucket has begun; an empty bucket is no bar', () => {
    expect(settledM5FromM1([bar(0, 100), bar(2, 102), bar(11, 111)]).map((one) => one.time)).toEqual([T0])
  })

  it('nothing from nothing', () => {
    expect(settledM5FromM1([])).toEqual([])
  })
})
