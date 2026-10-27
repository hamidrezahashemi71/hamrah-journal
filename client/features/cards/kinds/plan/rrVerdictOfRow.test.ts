import { describe, expect, it } from 'vitest'

import { rrVerdictOfRow } from './rrVerdictOfRow.ts'

/** Gold, 4400.00 with a 1.00 stop: 4402.00 is 2.00 R, 4401.50 is 1.50 R (the compliance spec's figures). */
const AT = { entryScaled: 440_000, stopScaled: 439_900 }

describe('the R:R note, read off the S2 row (D-770)', () => {
  it('kept, broken with the target that reaches the floor, or a floor not set', () => {
    expect(rrVerdictOfRow({ gate: 'S2', pass: true, reason: { key: 'rr-ok', rr_hundredths: 200, min_hundredths: 200, source: 'account' } }, { ...AT, targetScaled: 440_200 }))
      .toEqual({ state: 'within', limit: 200, actual: 200 })
    expect(rrVerdictOfRow({ gate: 'S2', pass: false, reason: { key: 'rr-below', rr_hundredths: 150, min_hundredths: 200, source: 'account' } }, { ...AT, targetScaled: 440_150 }))
      .toEqual({ state: 'broken', finding: { limitHundredths: 200, actualHundredths: 150, targetAtLimitScaled: 440_200 } })
    expect(rrVerdictOfRow({ gate: 'S2', pass: true, reason: { key: 'rr-unset', rr_hundredths: 200 } }, { ...AT, targetScaled: 440_200 }))
      .toEqual({ state: 'unchecked', missing: 'no-floor' })
  })

  it('no target is «not checked», never «under the floor»; no position says nothing', () => {
    expect(rrVerdictOfRow({ gate: 'S2', pass: false, reason: { key: 'rr-below', rr_hundredths: 0, min_hundredths: 200, source: 'account' } }, { ...AT, targetScaled: null }))
      .toEqual({ state: 'unchecked', missing: 'no-target' })
    expect(rrVerdictOfRow({ gate: 'S2', pass: false, reason: { key: 'rr-below', rr_hundredths: 0, min_hundredths: 200, source: 'account' } }, { entryScaled: null, stopScaled: null, targetScaled: null }))
      .toEqual({ state: 'unchecked', missing: 'no-position' })
  })
})
