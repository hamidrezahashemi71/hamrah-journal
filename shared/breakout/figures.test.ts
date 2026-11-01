import { describe, expect, it } from 'vitest'

import type { OhlcBar } from '../sp2l/bars.ts'
import { atrScaledOf, atrSumOf, barBodyBp, barSizeBp, compressionBp, overlapBp, truncDiv } from './figures.ts'

/**
 * **BRK-1's bar figures at their edges** (D-867) — hand-built rows whose answers are worked out in the comments. The
 * October file holds the same definitions against an independent oracle (`snapshot.fixture.test.ts`).
 */
const B = 4_000_000
const row = (open: number, high: number, low: number, close: number, index = 0): OhlcBar => ({ time: index * 300, open: B + open, high: B + high, low: B + low, close: B + close })
/** `n` rows of range 1.000 with no gap, so every true range is exactly 1000. */
const flat = (n: number): OhlcBar[] => Array.from({ length: n }, (_, index) => row(0, 500, -500, 0, index))

describe('ATR(14, M5), true range, kept whole', () => {
  it('is Σ of the last 14 true ranges, and null with fewer rows or a market that never moved', () => {
    expect(atrSumOf(flat(14))).toBe(14_000)
    expect(atrSumOf(flat(13))).toBeNull()
    expect(atrSumOf(Array.from({ length: 14 }, (_, index) => row(0, 0, 0, 0, index)))).toBeNull()
  })

  it('takes the gap to the previous close (true range, as SIG-A) and reads to the nearest tick', () => {
    const gapped = [...flat(14), row(3000, 3500, 2500, 3000, 14)] // |3500 − 0| = 3500 > its own range
    expect(atrSumOf(gapped)).toBe(13 * 1000 + 3500)
    expect(atrScaledOf(16_500)).toBe(1179) // 1178.57… → 1179
    expect(atrScaledOf(7)).toBe(1) // a half goes up
  })
})

describe('compression and size, in bp of ATR', () => {
  it('compression = mean range of the last 6 ÷ ATR: 600 ÷ 1000 = 6000', () => {
    const rows = [...flat(8), ...Array.from({ length: 6 }, (_, index) => row(0, 300, -300, 0, 8 + index))]
    expect(compressionBp(rows, 14_000)).toBe(6000)
    expect(compressionBp(flat(5), 14_000)).toBeNull()
  })

  it('size = the signal range ÷ ATR, truncated: 1500 ÷ (16 500 / 14) = 12 727.27… → 12 727', () => {
    expect(barSizeBp(row(0, 1500, 0, 1000), 16_500)).toBe(12_727)
  })
})

describe('the signal bar\'s body, signed by the card\'s side', () => {
  it('is + closing toward and − against, truncated toward zero', () => {
    const up = row(100, 1000, 0, 700)
    expect(barBodyBp(up, 'LONG')).toBe(6000)
    expect(barBodyBp(up, 'SHORT')).toBe(-6000)
    expect(barBodyBp(row(0, 3, 0, 1), 'SHORT')).toBe(-3333) // −3333.3…, never −3334
  })

  it('is null on a bar with no range', () => {
    expect(barBodyBp(row(5, 5, 5, 5), 'LONG')).toBeNull()
  })

  it('truncates toward zero on both sides', () => {
    expect(truncDiv(-7, 2)).toBe(-3)
    expect(truncDiv(7, 2)).toBe(3)
    expect(Object.is(truncDiv(-1, 3), 0)).toBe(true) // a +0: SQLite is never handed −0
    expect(Object.is(barBodyBp(row(1, 30_000, 0, 0), 'LONG'), 0)).toBe(true)
  })
})

describe('overlap of the last 6 bodies, ÷ the smaller body', () => {
  const six = (pairs: readonly (readonly [number, number])[]): OhlcBar[] => pairs.map(([open, close], index) => row(open, Math.max(open, close) + 10, Math.min(open, close) - 10, close, index))

  it('is 10 000 for one body repeated and 0 for bodies apart', () => {
    expect(overlapBp(six(Array.from({ length: 6 }, () => [0, 100] as const)))).toBe(10_000)
    expect(overlapBp(six([[0, 100], [200, 300], [400, 500], [600, 700], [800, 900], [1000, 1100]]))).toBe(0)
  })

  it('shares half of the smaller body: each pair 5000', () => {
    expect(overlapBp(six([[0, 200], [100, 300], [200, 400], [300, 500], [400, 600], [500, 700]]))).toBe(5000)
  })

  it('counts a doji whole inside the other body, and not at all outside it', () => {
    // The five pairs: a doji inside a body (10 000), a doji below a body (0), a doji above one (0), two dojis at one
    // price (10 000), a doji above a body (0) — 20 000 / 5.
    const rows = six([[0, 100], [50, 50], [300, 400], [500, 500], [500, 500], [0, 100]])
    expect(overlapBp(rows)).toBe(4000)
  })

  it('is null with fewer than 6 rows', () => {
    expect(overlapBp(six([[0, 1], [0, 1], [0, 1], [0, 1], [0, 1]]))).toBeNull()
  })
})
