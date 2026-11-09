import { describe, expect, it } from 'vitest'

import { buildMorningPack, morningPackText } from './morning-pack.ts'
import { withPrep } from './morning-prep.ts'

/**
 * **The prep in the morning pack** (PREP-1, R3, D-943): printed after the zones as facts to cite, its prices among
 * those an answer may quote — and nothing at all on a day with no prep. Red-proof, against this file alone: `withPrep`
 * leaving `prices` as it was — "may quote" failed.
 */
const pack = buildMorningPack({ symbol: 'XAUUSD', priceScale: 100, m1: [], nowBroker: Date.UTC(2026, 10, 9, 9, 35) / 1000 })
const LEVELS = [{ name: 'OR-H', price_scaled: 413_419, touches_48h: 2 }, { name: 'RN', price_scaled: 410_000, touches_48h: null }]

describe('the prep in the morning pack', () => {
  it('is printed after the zones, as facts to cite — not zones', () => {
    const text = morningPackText(withPrep(pack, LEVELS))
    expect(text.split('\n').slice(-3)).toEqual(["## The prep indicator's 09:30 levels — facts to cite, not zones", 'OR-H 4134.19 x2', 'RN 4100.00'])
    expect(withPrep(pack, LEVELS).candidates).toEqual(pack.candidates)
  })

  it('makes its prices ones an answer may quote', () => {
    expect([...withPrep(pack, LEVELS).prices]).toEqual(expect.arrayContaining([413_419, 410_000]))
    expect(pack.prices.has(413_419)).toBe(false)
  })

  it('changes nothing on a day with no prep', () => {
    expect(withPrep(pack, [])).toBe(pack)
    expect(morningPackText(pack)).not.toContain('prep')
  })
})
