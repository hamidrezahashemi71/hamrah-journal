import { describe, expect, it } from 'vitest'

import { feedFits, pxOf, roomBeside } from './fits.ts'

/**
 * **The side column's room** (FIELD-1G, D-625; the column since FIELD-3, D-636) — the sessions box and the position feed
 * are drawn by it together. The screen at real widths is `e2e/position-feed.spec.ts`'s. Red-proof, run against this file
 * alone: the room measured on the start side.
 */
describe('feedFits', () => {
  it('fits at the need and above, not below, and never before both are known', () => {
    expect(feedFits(280, 280)).toBe(true)
    expect(feedFits(279, 280)).toBe(false)
    expect(feedFits(null, 280)).toBe(false)
    expect(feedFits(500, null)).toBe(false)
  })
})

describe('roomBeside', () => {
  // A 1320 px window with the 160 px rail: the 600 px column sits from 440 to 1040 — 280 px either side.
  it('measures the inline-end side: past the right edge in English, before the left edge in Farsi', () => {
    expect(roomBeside({ left: 440, right: 1040 }, 1320, 'ltr')).toBe(280)
    expect(roomBeside({ left: 280, right: 880 }, 1320, 'rtl')).toBe(280)
    expect(roomBeside({ left: 440, right: 1040.5 }, 1320, 'ltr')).toBe(279)
  })
})

describe('pxOf', () => {
  it('reads a px token, and nothing else', () => {
    expect(pxOf(' 280px')).toBe(280)
    expect(pxOf('17.5rem')).toBeNull()
    expect(pxOf('')).toBeNull()
  })
})
