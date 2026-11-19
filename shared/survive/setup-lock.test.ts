import { describe, expect, it } from 'vitest'

import { setupOutside } from './setup-lock.ts'

/**
 * **The setup lock** (SURVIVE-1 §3, D-781): a list of names, warned against, never enforced.
 *
 * Red-proofs, each against this file alone: compared by id instead of name (a new version warned); «Main» warned (HOUG-1
 * item 8, his "never 'outside the plan'", D-1026); an untagged card warned — each turned a case below red.
 */
const SP2L_10 = { id: 'SP2L@1.0', name: 'SP2L' }
const SP2L_11 = { id: '6f1c0a52-1d1e-4f61-8e2a-5b7f0c1e7f20', name: 'SP2L' }
const OTHER = { id: '0c4d6b1e-9a3d-4f61-8e2a-5b7f0c1e7f20', name: 'BRK' }
const NONE = { id: 'NONE', name: null }

describe('a setup against the account’s list', () => {
  it('is never outside while the list is off', () => {
    for (const setup of [SP2L_10, OTHER, NONE, null]) expect(setupOutside(null, setup)).toBe(false)
  })

  it('takes every version of a listed setup', () => {
    expect(setupOutside(['SP2L'], SP2L_10)).toBe(false)
    expect(setupOutside(['SP2L'], SP2L_11)).toBe(false)
  })

  it('is outside under another name', () => {
    expect(setupOutside(['SP2L'], OTHER)).toBe(true)
  })

  it('is never outside on «Main», the built-in play — his main path, never "outside the plan" (HOUG-1, D-1026)', () => {
    expect(setupOutside(['SP2L'], NONE)).toBe(false)
    expect(setupOutside([], NONE)).toBe(false)
  })

  it('says nothing of a card not tagged yet', () => {
    expect(setupOutside(['SP2L'], null)).toBe(false)
  })
})
