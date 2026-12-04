import { describe, expect, it } from 'vitest'

import { feedFits, pxOf, roomBefore, roomBeside } from './fits.ts'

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

describe('roomBefore', () => {
  // GUARD-BOX-1 C5 (D-1143): the start column's side — between the rail's inline-end edge and the column's inline-start
  // edge. A 1440 px window with the 160 px rail: the 600 px column from 500 to 1100 in English — 340 px each side.
  it('measures the inline-start side: from the rail\'s right to the column\'s left in English, the column\'s right to the rail\'s left in Farsi', () => {
    expect(roomBefore({ left: 500, right: 1100 }, { left: 0, right: 160 }, 'ltr')).toBe(340)
    expect(roomBefore({ left: 340, right: 940 }, { left: 1280, right: 1440 }, 'rtl')).toBe(340)
    expect(roomBefore({ left: 500.5, right: 1100.5 }, { left: 0, right: 160.75 }, 'ltr')).toBe(339)
  })

  it('with the rail put away — a box of no width at the window\'s inline-start edge — the room is the window\'s from that edge', () => {
    expect(roomBefore({ left: 420, right: 1020 }, { left: 0, right: 0 }, 'ltr')).toBe(420)
    expect(roomBefore({ left: 420, right: 1020 }, { left: 1440, right: 1440 }, 'rtl')).toBe(420)
  })

  it('at 1280 with the rail, 260 px: the start column is not drawn — the same need as the side column\'s', () => {
    expect(feedFits(roomBefore({ left: 420, right: 1020 }, { left: 0, right: 160 }, 'ltr'), 280)).toBe(false)
  })
})

describe('pxOf', () => {
  it('reads a px token, and nothing else', () => {
    expect(pxOf(' 280px')).toBe(280)
    expect(pxOf('17.5rem')).toBeNull()
    expect(pxOf('')).toBeNull()
  })
})
