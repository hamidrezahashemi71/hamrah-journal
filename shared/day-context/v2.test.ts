import { describe, expect, it } from 'vitest'

import { bucketRows, kellyFraction, shrunkWinRate, suggestion, type BucketRow } from './v2.ts'

/**
 * **v2, by hand** (CTX-1 item 6). R in hundredths.
 *
 *   with     +2, +1, +3, −1   W 3, L 1, n 4: p = 4/6, b = (6/3)/(1/1) = 2, f* = 4/6 − (2/6)/2 = 1/2
 *   range    +2, +2, −1, −1   W 2, L 2, n 4: p = 3/6, b = 2/1 = 2,          f* = 1/2 − (1/2)/2 = 1/4  → w = 0.50
 *   against  +2, −1, −1, −1   W 1, L 3, n 4: p = 2/6, b = 2/1 = 2,          f* = 2/6 − (4/6)/2 = 0    → w = 0
 *
 * Red-proofs, each against this file alone (three): p unshrunk (wins / n); the gate at > 20 instead of ≥ 20; no clamp
 * above 1.00 — each turned a case below red.
 */
const rows = (alignment: BucketRow['alignment'], rs: readonly number[]): BucketRow[] => rs.map((r_hundredths) => ({ alignment, r_hundredths }))
const WITH = rows('WITH', [200, 100, 300, -100])
const RANGE = rows('RANGE', [200, 200, -100, -100])
const AGAINST = rows('AGAINST', [200, -100, -100, -100])
const times = <T>(n: number, list: readonly T[]): T[] => Array.from({ length: n }, () => list).flat()

describe('shrinkage', () => {
  it('pulls p toward ½: no trades is ½, one win of one is 2/3, not 1', () => {
    expect(shrunkWinRate(0, 0)).toEqual({ num: 1, den: 2 })
    expect(shrunkWinRate(1, 1)).toEqual({ num: 2, den: 3 })
  })
})

describe('kellyFraction', () => {
  it('is ½ for the with-bucket and ¼ for the range bucket', () => {
    const fw = kellyFraction(WITH.map((row) => row.r_hundredths))
    expect(Number(fw.num) / Number(fw.den)).toBe(0.5)
    const fr = kellyFraction(RANGE.map((row) => row.r_hundredths))
    expect(Number(fr.num) / Number(fr.den)).toBe(0.25)
  })
  it('is 0 when p − (1 − p)/b is at or below 0, with no wins, and with no trades', () => {
    expect(kellyFraction(AGAINST.map((row) => row.r_hundredths)).num).toBe(0n)
    expect(kellyFraction([-100, -50]).num).toBe(0n)
    expect(kellyFraction([]).num).toBe(0n)
  })
  it('is p when there is no loss to divide by', () => {
    expect(kellyFraction([100, 0])).toEqual({ num: 2n, den: 4n })
  })
})

describe('suggestion — the weight, and the gate', () => {
  /**
   * Each bucket five times over (n = 20), so the shrinkage moves p: with 15 wins of 20, p = 16/22 and f* = 13/22; range
   * 10 of 20, p = 11/22 and f* = 11/44; so w = (11/44) / (13/22) = 11/26 = 0.4230… → 4230 bp. Against: p = 6/22,
   * f* = 6/22 − 8/22 < 0 → 0. (At n = 4 the same mix gave 0.50: a small bucket is pulled toward ½ harder.)
   */
  it('suggests 0.4230 for the range bucket and 0 against, by the ratio of the two edges', () => {
    const all = [...times(5, WITH), ...times(5, RANGE), ...times(5, AGAINST)]
    expect(suggestion(all, 'RANGE')).toEqual({ suggested_bp: 4_230, n_bucket: 20, n_with: 20, offered: true })
    expect(suggestion(all, 'AGAINST')).toEqual({ suggested_bp: 0, n_bucket: 20, n_with: 20, offered: true })
  })

  it('clamps a bucket that did better than with the context at 1.00', () => {
    expect(suggestion([...times(5, WITH), ...times(5, rows('RANGE', [300, 300, 300, -100]))], 'RANGE').suggested_bp).toBe(10_000)
  })

  it('offers nothing below 20 in either bucket — 19 is not enough, 20 is', () => {
    const nineteen = [...times(5, WITH), ...times(5, RANGE).slice(1)]
    expect(suggestion(nineteen, 'RANGE')).toMatchObject({ n_bucket: 19, offered: false })
    expect(suggestion([...times(5, WITH).slice(1), ...times(5, RANGE)], 'RANGE')).toMatchObject({ n_with: 19, offered: false })
    expect(suggestion([...times(5, WITH), ...times(5, RANGE)], 'RANGE')).toMatchObject({ offered: true })
  })

  it('suggests nothing when trading with the context had no edge to compare with', () => {
    expect(suggestion([...times(5, AGAINST), ...times(5, rows('WITH', [-100, -100, 100, -100]))], 'AGAINST')).toMatchObject({ suggested_bp: null, offered: false })
  })
})

describe('bucketRows — the call in force at each fill, on its own day', () => {
  const calls = [
    { symbol: null, day: '2026-10-14', context: 'DOWN' as const, set_at: '2026-10-14T08:10:00+03:30' },
    { symbol: null, day: '2026-10-14', context: 'RANGE' as const, set_at: '2026-10-14T09:43:00+03:30' },
    { symbol: null, day: '2026-10-15', context: 'UP' as const, set_at: '2026-10-15T08:00:00+03:30' },
  ]
  const trade = (day: string, clock: string, direction: 'LONG' | 'SHORT' = 'LONG') => ({ direction, day, occurred_at: `${day}T${clock}+03:30`, r_hundredths: 100 })
  it('places each trade by the call in force when it was filled', () => {
    expect(bucketRows([trade('2026-10-14', '09:42:00'), trade('2026-10-14', '09:44:00'), trade('2026-10-14', '08:00:00'), trade('2026-10-15', '09:00:00', 'SHORT')], calls)
      .map((row) => row.alignment)).toEqual(['AGAINST', 'RANGE', 'UNSET', 'AGAINST'])
  })
  it('never reads another day’s call: a fill on a day with none is UNSET', () => {
    expect(bucketRows([trade('2026-10-16', '09:00:00')], calls)).toEqual([{ alignment: 'UNSET', r_hundredths: 100 }])
  })
})
