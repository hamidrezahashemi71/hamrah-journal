import { describe, expect, it } from 'vitest'

import { glanceFits, widthOfRow } from './glanceFit.ts'

/**
 * **Where a folded card's glance stands** (UX-12 item 10, D-1109). The room is the header's; the parts are the lead's
 * natural width, the glance's, and the corner's. Red-proofs, this file alone: `<=` turned to `<` (the exact fit red); the
 * glance's own width left out of the sum (one px over red); the zero-width guard taken out (the empty glance red); an
 * empty part counted with a gap (the no-amount case red).
 */
const ROOM = { header: 400, lead: 90, glance: 246, rest: [48], gap: 8 }

describe('the glance on the header’s row', () => {
  it('fits exactly at the room, and not one pixel past it', () => {
    expect(90 + 8 + 246 + 8 + 48).toBe(400)
    expect(glanceFits(ROOM)).toBe(true)
    expect(glanceFits({ ...ROOM, glance: 247 })).toBe(false)
    expect(glanceFits({ ...ROOM, header: 399 })).toBe(false)
  })

  it('counts the lead’s whole natural width: a row of tags sends it under', () => {
    expect(glanceFits({ ...ROOM, lead: 91 })).toBe(false)
  })

  it('counts everything else on the row — and a part with no width takes no gap', () => {
    expect(glanceFits({ ...ROOM, rest: [48, 60] })).toBe(false)
    expect(glanceFits({ ...ROOM, rest: [0, 48] })).toBe(true)
  })

  it('never puts an empty glance on the row', () => {
    expect(glanceFits({ ...ROOM, glance: 0 })).toBe(false)
  })
})

describe('a row’s own width', () => {
  it('is its parts and the gaps between them', () => {
    expect(widthOfRow([20, 30, 40], 8)).toBe(106)
    expect(widthOfRow([20, 0, 40], 8)).toBe(68)
    expect(widthOfRow([], 8)).toBe(0)
  })
})
