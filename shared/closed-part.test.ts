import { describe, expect, it } from 'vitest'

import { closedPart, closedParts } from './closed-part.ts'

/**
 * **"1.65 of 3.30"** (UX-5, D-498). His FeneFX position 12497401: a 3.30-lot sell closed by two deals of 1.65.
 *
 * Red-proofs, each run against this file alone: `<` made `<=` (a whole close became a part); the trade's volume read
 * as 0 when absent (`?? 0` — every result of a typed trade became "… of 0.00"); the lookup by `id` in place of
 * `settles_card_id` — each turned a case below red.
 */
const TRADE = { id: 'trade', volume_lots_hundredths: 330 }

describe('the part one close closed', () => {
  it('is the deal’s volume of the trade’s, when it is less', () => {
    expect(closedPart({ closed_volume_lots_hundredths: 165 }, TRADE)).toEqual({ closed: 165, of: 330 })
    expect(closedPart({ closed_volume_lots_hundredths: 1 }, TRADE)).toEqual({ closed: 1, of: 330 })
    expect(closedPart({ closed_volume_lots_hundredths: 329 }, TRADE)).toEqual({ closed: 329, of: 330 })
  })

  it('is nothing when the close was the whole trade', () => {
    expect(closedPart({ closed_volume_lots_hundredths: 330 }, TRADE)).toBeNull()
  })

  it.each([
    ['the result’s volume was not read', { closed_volume_lots_hundredths: null }, TRADE],
    ['the result settles no trade', { closed_volume_lots_hundredths: 165 }, undefined],
    ['the trade he typed has no volume', { closed_volume_lots_hundredths: 165 }, { volume_lots_hundredths: null }],
    ['the close is larger than the trade’s own volume', { closed_volume_lots_hundredths: 495 }, TRADE],
  ])('is nothing when %s — never a guess, never "of 0.00"', (_label, result, trade) => {
    expect(closedPart(result, trade)).toBeNull()
  })
})

describe('every part of a read', () => {
  it('keys each part by the settling card, through its link, and leaves the rest out', () => {
    const settling = [
      { id: 'first-half', settles_card_id: 'trade', closed_volume_lots_hundredths: 165 },
      { id: 'second-half', settles_card_id: 'trade', closed_volume_lots_hundredths: 165 },
      { id: 'whole', settles_card_id: 'other', closed_volume_lots_hundredths: 15 },
      { id: 'typed', settles_card_id: 'trade', closed_volume_lots_hundredths: null },
      { id: 'unlinked', settles_card_id: null, closed_volume_lots_hundredths: 165 },
      // Its own id is a trade's id; only its link may find the trade.
      { id: 'trade', settles_card_id: null, closed_volume_lots_hundredths: 165 },
    ]
    const settled = [TRADE, { id: 'other', volume_lots_hundredths: 15 }]
    expect(closedParts(settling, settled)).toEqual({
      'first-half': { closed: 165, of: 330 },
      'second-half': { closed: 165, of: 330 },
    })
  })

  it('is empty for a day with no settling card', () => {
    expect(closedParts([], [TRADE])).toEqual({})
  })
})
