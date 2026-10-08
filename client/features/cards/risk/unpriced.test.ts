import { describe, expect, it } from 'vitest'

import { initialDraft } from './recompute.ts'
import { applyUnpriced } from './unpriced.ts'

/**
 * **With no symbol picked, what he types into the risk boxes still reaches the draft** (day 22, D-305).
 * Found by `display-vs-record.spec.ts`: Risk % showed 2.00 and the row saved the 1.00% seed.
 */
describe('an edit with no instrument to price it', () => {
  const seed = initialDraft('SHORT') // 1.00% in percent mode, no prices, no volume

  it('records the risk percentage he typed', () => {
    expect(applyUnpriced(seed, { field: 'RISK_PCT', riskPctBp: 200 }, 1_000_000)).toMatchObject({
      riskPctBp: 200,
      riskInputMode: 'PERCENT',
      volumeLotsHundredths: null, // nothing to size from: the prices are inert
    })
  })

  it('records money as a percentage of a known balance — 150.00 of 10,000.00 is 150 bp', () => {
    expect(applyUnpriced(seed, { field: 'RISK_MONEY', riskMinor: 15_000 }, 1_000_000)).toMatchObject({
      riskPctBp: 150,
      riskInputMode: 'MONEY',
    })
  })

  it('leaves the percentage alone when there is no balance for money to be a percentage of', () => {
    expect(applyUnpriced(seed, { field: 'RISK_MONEY', riskMinor: 15_000 }, null).riskPctBp).toBe(seed.riskPctBp)
  })

  it('records the size he typed', () => {
    expect(applyUnpriced(seed, { field: 'VOLUME', volumeLotsHundredths: 4 }, 1_000_000).volumeLotsHundredths).toBe(4)
  })

  it('writes no price — there is no scale to have read one at', () => {
    expect(applyUnpriced(seed, { field: 'ENTRY', entryScaled: 439_412 }, 1_000_000)).toBe(seed)
  })
})
