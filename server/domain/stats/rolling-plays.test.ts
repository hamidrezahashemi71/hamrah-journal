import { describe, expect, it } from 'vitest'

import { ACCOUNT, day, tables, trade } from '../../test-support/stats-tables.ts'
import { statsOf } from './report.ts'

/**
 * **Rolling expectancy and the per-play rows** (STATS-1C A3, A4; D-986), from datasets as the CSV holds them. Red-proofs,
 * each against this file alone: a window that starts before it is full; an unknown R read as 0 in a window; the
 * never-tagged trades dropped from the plays.
 */
const D1 = '2026-10-20'
const D2 = '2026-10-21'
const scope = { account: ACCOUNT, from: D1, to: D2 }
const hhmm = (index: number): string => `${String(9 + Math.floor(index / 6)).padStart(2, '0')}:${String((index % 6) * 10).padStart(2, '0')}`

describe('rolling expectancy', () => {
  it('starts at the window’s own trade, each point the mean of the window ending there — R over the ones with an R', () => {
    // 22 trades in close order: +1.00 (+0.10R) each, but the 21st has no R and the 22nd loses −20.00 (−2.00R).
    const trades = Array.from({ length: 22 }, (_, index) => trade(D1, hhmm(index), index === 20 ? { net: '1.00' } : index === 21 ? { net: '-20.00', r: '-2.00' } : { net: '1.00', r: '0.10' }))
    const report = statsOf(tables({ days: [day(D1)], trades }), scope)
    expect(report.rolling.w50).toEqual([])
    expect(report.rolling.w20.map((point) => point.k)).toEqual([20, 21, 22])
    expect(report.rolling.w20[0]).toEqual({ k: 20, day: D1, mean: { net_minor: 100, r_hundredths: 10, r_n: 20 } })
    expect(report.rolling.w20[1]?.mean).toEqual({ net_minor: 100, r_hundredths: 10, r_n: 19 })
    // trades 3–22: 18 × 1.00 + 1.00 − 20.00 = −1.00 ÷ 20 = −0.05; R 18 × 0.10 − 2.00 = −0.20 ÷ 19 = −0.0105 → −0.01.
    expect(report.rolling.w20[2]?.mean).toEqual({ net_minor: -5, r_hundredths: -1, r_n: 19 })
  })
})

describe('per play', () => {
  it('has a row for every setup, «بدون ستاپ» and the never-tagged — their n adding up to the closed trades', () => {
    const trades = [
      trade(D1, '09:00', { net: '9.42', r: '2.00', setup: 'BLSH v1.0' }),
      trade(D1, '09:30', { net: '-4.71', r: '-1.00', setup: 'BLSH v1.0' }),
      trade(D1, '10:00', { net: '4.71', r: '1.00', setup: 'none' }),
      trade(D2, '09:00', { net: '-4.71' }),
      trade(D2, '09:30', { net: '2.35', r: '0.50' }),
      trade(D2, '10:00', { state: 'open', closed_at: null, closed_day: null, setup: 'SP2L v1.1' }),
    ]
    const report = statsOf(tables({ days: [day(D1), day(D2)], trades }), scope)
    // By net, the most first; BLSH and «بدون ستاپ» tie at +4.71 and go by their spelling; the never-tagged last.
    expect(report.plays.map((row) => [row.setup, row.n, row.wins_n, row.win_bp, row.total.net_minor])).toEqual([
      ['BLSH v1.0', 2, 1, 5_000, 471],
      ['none', 1, 1, 10_000, 471],
      [null, 2, 1, 5_000, -236],
    ])
    expect(report.plays.reduce((total, row) => total + row.n, 0)).toBe(report.closed_n)
    expect(report.plays.at(-1)?.expectancy).toMatchObject({ n: 2, net_minor: -118, r_hundredths: 50, r_n: 1, r_unknown_n: 1 })
  })
})
