import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import type { Direction } from '../schemas/primitives.ts'
import { M1_SECONDS, type OhlcBar } from '../sp2l/bars.ts'
import { detectSp2l, hasBodyToward, isOutsizedBar } from '../sp2l/detect.ts'
import { readOctoberBars } from '../sp2l/fixtures/read-fixtures.ts'
import { approachOf } from './approach.ts'

/**
 * **SPIKE, CHANNEL, NONE** (the owner's ruling 1, D-868). SPIKE is SP2L's own two signal-bar tests — the brief's "SIG-A's
 * discriminator (no second implementation)" — so the October file must agree bar for bar with the detector's functions,
 * and every one of the detector's 201 hits must be a SPIKE on its side.
 */
const B = 4_000_000
const row = (open: number, high: number, low: number, close: number, index: number): OhlcBar => ({ time: index * 300, open: B + open, high: B + high, low: B + low, close: B + close })
/** Ten rows of range 1000: the signal needs 1500, and a body of 900 toward. */
const ten = (drift = 0): OhlcBar[] => Array.from({ length: 10 }, (_, index) => row(index * drift, index * drift + 500, index * drift - 500, index * drift, index))

describe('the approach at its thresholds', () => {
  it('is a SPIKE at exactly 1.5 × the mean range and a 60 % body toward', () => {
    expect(approachOf([...ten(), row(0, 1500, 0, 900, 10)], 'LONG')).toBe('SPIKE')
    expect(approachOf([...ten(), row(900, 1500, 0, 0, 10)], 'SHORT')).toBe('SPIKE')
  })

  it('is no spike one tick short of either test', () => {
    expect(approachOf([...ten(), row(0, 1499, 0, 899, 10)], 'LONG')).not.toBe('SPIKE')
    expect(approachOf([...ten(), row(1, 1500, 0, 900, 10)], 'LONG')).not.toBe('SPIKE')
  })

  it('is a CHANNEL when the last 6 rows drifted toward, NONE when they did not', () => {
    const drifting = [...ten(40), row(400, 900, 300, 450, 10)]
    expect(approachOf(drifting, 'LONG')).toBe('CHANNEL')
    expect(approachOf(drifting, 'SHORT')).toBe('NONE')
    expect(approachOf([...ten(), row(0, 500, -500, 0, 10)], 'LONG')).toBe('NONE')
  })

  it('is unknown with fewer than 11 rows', () => {
    expect(approachOf(ten(), 'LONG')).toBeNull()
  })
})

describe('one implementation with SP2L (D-868)', () => {
  const bars = readOctoberBars()

  it('agrees with the detector\'s own two tests on every bar of the October file, both sides', () => {
    let spikes = 0
    for (let index = 10; index < bars.length; index += 1) {
      for (const side of ['LONG', 'SHORT'] as const satisfies readonly Direction[]) {
        const expected = isOutsizedBar(bars, index) === true && hasBodyToward(bars[index] as OhlcBar, side)
        expect(approachOf(bars.slice(index - 10, index + 1), side) === 'SPIKE').toBe(expected)
        if (expected) spikes += 1
      }
    }
    expect(spikes).toBeGreaterThan(201)
  })

  it('calls every one of the 201 hits\' signal bars a SPIKE on its side', () => {
    const hits = detectSp2l(bars, (bars.at(-1)?.time ?? 0) + M1_SECONDS)
    expect(hits).toHaveLength(201)
    for (const hit of hits) {
      const index = bars.findIndex((bar) => bar.time === hit.signal_time)
      expect(approachOf(bars.slice(index - 10, index + 1), hit.side)).toBe('SPIKE')
    }
  })

  it('imports the detector\'s tests rather than holding their thresholds', () => {
    const source = readFileSync(new URL('./approach.ts', import.meta.url), 'utf8')
    expect(source).toMatch(/import \{ hasBodyToward, isOutsizedBar \} from '\.\.\/sp2l\/detect\.ts'/)
    expect(source).not.toMatch(/volMult|bodyMin|volLookback/)
  })
})
