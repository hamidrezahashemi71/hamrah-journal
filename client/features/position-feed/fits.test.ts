import { describe, expect, it } from 'vitest'

import { FEED_STORAGE_KEY, readFeedOpen, writeFeedOpen } from './feedOpen.ts'
import { feedFits, pxOf, roomBeside } from './fits.ts'

/**
 * **The feed's room, and its fold remembered** (FIELD-1G, D-625). The screen at real widths is
 * `e2e/position-feed.spec.ts`'s. Red-proofs, each run against this file alone: the room measured on the start side; a
 * refused storage read taken as folded.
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

describe('the fold, per browser', () => {
  const store = (held: Record<string, string> = {}) => ({
    getItem: (key: string) => held[key] ?? null,
    setItem: (key: string, value: string) => { held[key] = value },
    held,
  })

  it('is open by default and after anything unknown; folded once written so', () => {
    expect(readFeedOpen(() => store())).toBe(true)
    expect(readFeedOpen(() => store({ [FEED_STORAGE_KEY]: 'banana' }))).toBe(true)
    const kept = store()
    expect(writeFeedOpen(() => kept, false)).toBe(true)
    expect(kept.held[FEED_STORAGE_KEY]).toBe('folded')
    expect(readFeedOpen(() => kept)).toBe(false)
  })

  it('is open when the browser refuses the read, and says so when it refuses the write', () => {
    const refused = () => { throw new Error('blocked') }
    expect(readFeedOpen(refused)).toBe(true)
    expect(writeFeedOpen(refused, false)).toBe(false)
  })
})
