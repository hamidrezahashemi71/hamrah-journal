import { describe, expect, it } from 'vitest'

import { dayLimitCheck } from './day-limit.ts'

/**
 * The daily loss limit (14, D-205). **Worked by hand**: a $10,000.00 start (1,000,000 minor) and a 3.00% limit
 * (300 bp). The loss is judged as printed — to the basis point, rounded to nearest, the way `riskPctBpOf` rounds.
 */
const START = 1_000_000
const LIMIT = 300

describe('dayLimitCheck', () => {
  it.each([
    ['a $120.00 loss is 1.20%, under the limit', -12_000, { lossBp: 120, limitBp: 300, reached: false }],
    ['a $300.00 loss is exactly the limit, which counts as reached', -30_000, { lossBp: 300, limitBp: 300, reached: true }],
    ['$299.50 prints 3.00%, so it has reached it', -29_950, { lossBp: 300, limitBp: 300, reached: true }],
    ['$299.49 prints 2.99%, so it has not', -29_949, { lossBp: 299, limitBp: 300, reached: false }],
    ['a $450.00 loss is 4.50%, past it', -45_000, { lossBp: 450, limitBp: 300, reached: true }],
    ['a loss of one cent is 0.00%, and still a loss', -1, { lossBp: 0, limitBp: 300, reached: false }],
  ])('%s', (_label, net, expected) => {
    expect(dayLimitCheck(net, START, LIMIT)).toEqual(expected)
  })

  it.each([
    ['no limit set', -45_000, START, null],
    ['a flat day', 0, START, LIMIT],
    ['a winning day', 5_000, START, LIMIT],
    ['a start of zero — no percentage of nothing', -5_000, 0, LIMIT],
    ['a start below zero', -5_000, -10_000, LIMIT],
  ])('says nothing for %s', (_label, net, start, limit) => {
    expect(dayLimitCheck(net, start, limit)).toBeNull()
  })
})
