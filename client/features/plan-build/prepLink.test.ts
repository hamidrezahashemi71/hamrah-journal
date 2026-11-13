import { describe, expect, it } from 'vitest'

import { prepLinkRefused } from './prepLink.ts'

const PREP = '0f1c2f4e-6b7a-4d3e-8a91-00000000aaaa'
const OTHER = '0f1c2f4e-6b7a-4d3e-8a91-00000000bbbb'
const prepSeed = { trigger_required: 1 as const, analysis_card_id: PREP }

describe('a prep level’s plan keeps its prep card (N3)', () => {
  it('refuses «از تحلیل» moved to another card, or cleared, before the first save', () => {
    expect(prepLinkRefused(prepSeed, false, OTHER)).toBe(true)
    expect(prepLinkRefused(prepSeed, false, null)).toBe(true)
  })

  it('lets the prep card itself through', () => {
    expect(prepLinkRefused(prepSeed, false, PREP)).toBe(false)
  })

  it('asks nothing of a plan that is not a prep level’s, nor of an edit', () => {
    expect(prepLinkRefused({ trigger_required: null, analysis_card_id: PREP }, false, OTHER)).toBe(false)
    expect(prepLinkRefused(undefined, false, OTHER)).toBe(false)
    expect(prepLinkRefused(prepSeed, true, OTHER)).toBe(false)
  })
})
