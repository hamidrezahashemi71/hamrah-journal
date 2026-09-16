import { describe, expect, it } from 'vitest'

import { breakEvenBp } from './break-even.ts'

/**
 * Break-even win rate, `p = 1 / (1 + R)` — `TRADING_MATH_AUDIT_AND_PLACEMENT.md` §1.5, before costs.
 *
 * **Worked by hand before the code**, in basis points: `10000 × 100 / (100 + R in hundredths)`, rounded to the
 * nearest. The first four rows are the audit's own table.
 */
describe('breakEvenBp', () => {
  it.each([
    [100, 5000], // 1.00 R → 50.00%
    [150, 4000], // 1.50 R → 40.00%
    [200, 3333], // 2.00 R → 1,000,000 / 300 = 3333.33 → 33.33%
    [300, 2500], // 3.00 R → 25.00%
    [50, 6667], //  0.50 R → 1,000,000 / 150 = 6666.67 → 66.67%
    [1, 9901], //   0.01 R → 1,000,000 / 101 = 9900.99 → 99.01%
    [1000, 909], // 10.00 R → 1,000,000 / 1100 = 909.09 → 9.09%
  ])('R:R %i hundredths needs %i bp', (rr, expected) => {
    expect(breakEvenBp(rr)).toBe(expected)
  })

  it.each([
    ['no R:R at all', null],
    ['a target at the entry — never 100%', 0],
    ['a negative ratio, which no position produces', -50],
  ])('says nothing for %s', (_label, rr) => {
    expect(breakEvenBp(rr)).toBeNull()
  })
})
