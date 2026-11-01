import { describe, expect, it } from 'vitest'

import { breakoutSessionAt } from './broker-session.ts'

/** **BRK-1's six sessions on the broker's clock** (D-868): the four windows, each open its first hour, at every edge. */
const hm = (hours: number, minutes = 0): number => hours * 60 + minutes

describe('breakoutSessionAt', () => {
  it.each([
    [hm(0), 'OTHER'], [hm(2, 59), 'OTHER'],
    [hm(3), 'ASIA'], [hm(9, 59), 'ASIA'],
    [hm(10), 'LONDON_OPEN'], [hm(10, 59), 'LONDON_OPEN'], [hm(11), 'LONDON'], [hm(16, 29), 'LONDON'],
    [hm(16, 30), 'NY_OPEN'], [hm(17, 29), 'NY_OPEN'], [hm(17, 30), 'NY'], [hm(19), 'NY'], [hm(23, 59), 'NY'],
  ] as const)('minute %i is %s', (minute, session) => {
    expect(breakoutSessionAt(minute)).toBe(session)
  })

  it('moves with the moment by one M5 bar across an edge (R4\'s shift)', () => {
    expect(breakoutSessionAt(hm(10, 55))).not.toBe(breakoutSessionAt(hm(11, 0)))
  })
})
