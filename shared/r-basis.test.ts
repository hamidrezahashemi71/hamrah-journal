import { describe, expect, it } from 'vitest'

import { rBasisOf, rMissingOf, type BasisFacts } from './r-basis.ts'
import { rHundredths } from './trade-outcome.ts'

/**
 * **The causes of a missing R and the basis of an R** (PLAYS-1C, D-1001). Red-proofs, each against this file alone: a
 * startup stop read as «بدون استاپ»; a risk of 0 read as a risk; a stop set 24 s after the fill read as at entry; a
 * typed R winning over a recorded one.
 */
const NONE: BasisFacts = {
  stop_price_scaled: null, stop_source: null, stop_set_broker_time: null, mt5_broker_time: null,
  startup_stop_scaled: null, close_stop_scaled: null,
}
const FILL = '2026-10-13T16:31:40'

describe('rMissingOf', () => {
  it('names the cause in the order a trade is checked, and none when there is a risk', () => {
    expect(rMissingOf(NONE, null)).toBe('NO_STOP')
    expect(rMissingOf({ ...NONE, startup_stop_scaled: 412_000 }, null)).toBe('STOP_LATER_UNSEEN')
    expect(rMissingOf({ ...NONE, close_stop_scaled: 412_000 }, null)).toBe('STOP_LATER_UNSEEN')
    expect(rMissingOf({ ...NONE, stop_price_scaled: 412_000 }, null)).toBe('RISK_UNKNOWN')
    expect(rMissingOf({ ...NONE, stop_price_scaled: 412_000 }, 0)).toBe('RISK_UNKNOWN')
    expect(rMissingOf({ ...NONE, stop_price_scaled: 412_000 }, 5_000)).toBeNull()
  })
})

describe('rBasisOf', () => {
  const recorded = (source: 'ORDER' | 'RECORDER' | 'TERMINAL_LOG', at: string, fill: string | null = FILL): BasisFacts =>
    ({ ...NONE, stop_price_scaled: 412_000, stop_source: source, stop_set_broker_time: at, mt5_broker_time: fill })

  it('reads a recorded R’s stop by the card’s own seconds without a stop', () => {
    expect(rBasisOf(recorded('ORDER', FILL), -120, null)).toBe('STOP_AT_ENTRY')
    expect(rBasisOf(recorded('RECORDER', FILL), -120, null)).toBe('STOP_AT_ENTRY')
    expect(rBasisOf(recorded('RECORDER', '2026-10-13T16:32:04'), -120, null)).toBe('STOP_LATER')
    expect(rBasisOf(recorded('TERMINAL_LOG', '2026-10-13T16:33:33'), 85, null)).toBe('STOP_LATER')
  })

  it('calls a stop with no moment untimed: typed on the card, no fill stamp, or a stamp before its own fill', () => {
    expect(rBasisOf({ ...NONE, stop_price_scaled: 412_000 }, 50, null)).toBe('STOP_UNTIMED')
    expect(rBasisOf(recorded('RECORDER', '2026-10-13T16:32:04', null), 50, null)).toBe('STOP_UNTIMED')
    expect(rBasisOf(recorded('RECORDER', '2026-10-13T16:31:00'), 50, null)).toBe('STOP_UNTIMED')
  })

  it('takes a typed R only where there is no recorded one — a stop recorded later wins', () => {
    expect(rBasisOf(NONE, null, -120)).toBe('TYPED_LATER')
    expect(rBasisOf(recorded('RECORDER', FILL), 40, -120)).toBe('STOP_AT_ENTRY')
    expect(rBasisOf(NONE, null, null)).toBeNull()
  })
})

describe('the one rounding of an R', () => {
  it('is half away from zero, and a loss that rounds to nothing is 0, never −0', () => {
    expect(rHundredths(-6_000, 5_000)).toBe(-120)
    expect(rHundredths(2_525, 1_000_000)).toBe(0)
    expect(rHundredths(-5, 1_000)).toBe(-1) // −0.005 R → −0.01
    expect(Object.is(rHundredths(-4, 1_000), 0)).toBe(true)
    expect(rHundredths(100, 0)).toBeNull()
  })
})
