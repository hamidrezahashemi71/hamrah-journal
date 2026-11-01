import { describe, expect, it } from 'vitest'

import { createAgreement, MINUTE_MS } from './agree.ts'

/**
 * **The pair of reads both BRK passes keep** (D-880): the same figure 60 to 119 seconds apart, of one unbroken watch, on
 * whatever clock it is handed — his journal hands it `Date.now`, one pace with the broker's, so its behaviour there is
 * BRK-2's as it was; the simulator hands it the host's real clock.
 */
const T = 1_000_000

describe('two equal reads', () => {
  it.each([
    [MINUTE_MS - 1, false],
    [MINUTE_MS, true],
    [2 * MINUTE_MS - 1, true],
    [2 * MINUTE_MS, false],
  ])('agree only 60 to 119 s apart — %i ms → %s', (apart, agrees) => {
    const agreement = createAgreement()
    expect(agreement.agrees('plan', 'A', T)).toBe(false) // the first read
    expect(agreement.agrees('plan', 'A', T + apart)).toBe(agrees)
  })

  it('a different figure is a new first read, and a pair is spent once it agreed', () => {
    const agreement = createAgreement()
    agreement.agrees('plan', 'A', T)
    expect(agreement.agrees('plan', 'B', T + MINUTE_MS)).toBe(false)
    expect(agreement.agrees('plan', 'B', T + 2 * MINUTE_MS)).toBe(true)
    expect(agreement.agrees('plan', 'B', T + 3 * MINUTE_MS)).toBe(false)
  })

  it('one too old to agree with becomes the first, so the next minute agrees', () => {
    const agreement = createAgreement()
    agreement.agrees('plan', 'A', T)
    expect(agreement.agrees('plan', 'A', T + 3 * MINUTE_MS)).toBe(false)
    expect(agreement.agrees('plan', 'A', T + 4 * MINUTE_MS)).toBe(true)
  })

  it('forgets every first read when a look is not watching, and one item\'s when its read said nothing', () => {
    const agreement = createAgreement()
    agreement.agrees('a', 'A', T)
    agreement.agrees('b', 'B', T)
    agreement.unwatched()
    expect(agreement.agrees('a', 'A', T + MINUTE_MS)).toBe(false)
    agreement.forget('a')
    expect(agreement.agrees('a', 'A', T + 2 * MINUTE_MS)).toBe(false)
    expect(agreement.agrees('a', 'A', T + 3 * MINUTE_MS)).toBe(true)
  })
})

describe('a host clock stepped back (NTP) — data-integrity-reviewer, item 01', () => {
  it('never pairs across the step: the read after it is a first read, and the pair forms a minute later', () => {
    const agreement = createAgreement()
    agreement.agrees('plan', 'A', T)
    expect(agreement.agrees('plan', 'A', T - 30_000)).toBe(false)
    expect(agreement.agrees('plan', 'A', T + 29_999)).toBe(false) // 59 999 ms after the read after the step
    expect(agreement.agrees('plan', 'A', T + 30_000)).toBe(true)
  })

  it('reads at once rather than waiting for the clock to catch up', () => {
    const agreement = createAgreement()
    agreement.mayRead('XAUUSD', T)
    expect(agreement.mayRead('XAUUSD', T - 3_600_000)).toBe(true)
  })
})

describe('the read itself', () => {
  it('is asked at most once a minute per group, whichever group asks between', () => {
    const agreement = createAgreement()
    expect(agreement.mayRead('XAUUSD', T)).toBe(true)
    expect(agreement.mayRead('EURUSD', T + 1000)).toBe(true)
    expect(agreement.mayRead('XAUUSD', T + 2000)).toBe(false)
    expect(agreement.mayRead('XAUUSD', T + MINUTE_MS - 1)).toBe(false)
    expect(agreement.mayRead('XAUUSD', T + MINUTE_MS)).toBe(true)
  })
})
