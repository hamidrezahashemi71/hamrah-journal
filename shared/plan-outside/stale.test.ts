import { describe, expect, it } from 'vitest'

import { ageMinutes, isStale, STALE_AFTER_SECONDS } from './stale.ts'

describe('the age of the read behind an outside plan', () => {
  it('is stale past the limit, not at it, and never when it is not known', () => {
    expect(STALE_AFTER_SECONDS).toBe(300)
    expect([299, 300, 301].map(isStale)).toEqual([false, false, true])
    expect(isStale(null)).toBe(false)
  })

  it('is said in whole minutes; a stamp well ahead of the journal’s clock is not an age', () => {
    expect([0, 59, 60, 301, -20, -60].map(ageMinutes)).toEqual([0, 0, 1, 5, 0, 0])
    expect(ageMinutes(-61)).toBeNull()
    expect(ageMinutes(null)).toBeNull()
  })
})
