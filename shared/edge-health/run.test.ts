import { describe, expect, it } from 'vitest'

import type { OhlcBar } from '../sp2l/bars.ts'
import { closeAt, syntheticDay as dayOf } from './fixtures/synthetic-day.ts'
import { SIGNAL1_PYRAMID } from './params.ts'
import { runEdge } from './run.ts'

/**
 * **The account loop at its edges** (SIG-C, D-886) — the reference's rules his files never sit on: the day's third
 * hit, a hit while a trade is open, the −2 % day stop exactly at its boundary, lots under the minimum, and the max
 * drawdown measured as the reference measures it.
 *
 * Each setup (`synthetic-day.ts`) has E1 = P + 0.650, SL = P − 1.536, 1R = 2.186: on 10 000.00 leg 1 is
 * ⌊100.00 ÷ (2.186 × 100)⌋ = 0.45 lot and leg 2 0.22. A winner reaches the target with the add on one bar:
 * leg 1 4.371 × 0.45 × 100 − 0.30 × 0.45 × 100 − 6.30 × 0.45 = 180.36, leg 2 2.185 × 0.22 × 100 − 6.60 − 1.386 =
 * 40.084 → 40.08: +220.44, R 2.20. A loser is stopped before any add: −(2.186 × 45 + 13.50 + 2.835) = −114.705 → −114.71.
 */

const XAUUSD = { price_scale: 1000, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1 }
const WIN = 22_044
const LOSS = -11_471

const run = (bars: readonly OhlcBar[], rules = SIGNAL1_PYRAMID) => runEdge({ bars, instrument: XAUUSD }, rules)
const hhmm = (time: number): string => `${String(Math.floor((time % 86_400) / 3600)).padStart(2, '0')}:${String(Math.floor((time % 3600) / 60)).padStart(2, '0')}`

describe('a trend day\'s trades', () => {
  it('takes a with-direction hit: 0.45 + 0.22 lot to the target — +220.44, 2.20R', () => {
    const result = run(dayOf('2026-10-14', 'UP', [['10:30', 'win']]))
    expect([result.days, result.trend_days]).toEqual([1, 1])
    expect(result.trades).toMatchObject([{ lots_hundredths: 45, lots2_hundredths: 22, outcome: 'TARGET', net_minor: WIN, r_hundredths: 220, day_open_minor: 1_000_000 }])
    expect([result.sum_r_hundredths, result.net_minor, result.end_balance_minor]).toEqual([220, WIN, 1_000_000 + WIN])
    expect(result.by_hour).toEqual([{ hour: 10, trades: 1, sum_r_hundredths: 220, net_minor: WIN }])
  })

  it('trades nothing on a RANGE morning — the reference\'s TR day', () => {
    const result = run(dayOf('2026-10-14', 'FLAT', [['10:30', 'win']]))
    expect([result.days, result.trend_days, result.trades.length]).toEqual([1, 0, 0])
  })

  it('takes two a day, never the third', () => {
    const result = run(dayOf('2026-10-14', 'UP', [['10:30', 'win'], ['11:00', 'win'], ['11:30', 'win']]))
    expect(result.trades.map((trade) => hhmm(trade.signal_time))).toEqual(['10:30', '11:00'])
  })

  it('passes over a hit while a trade is open, and takes the next one after its exit', () => {
    const bars = closeAt(dayOf('2026-10-14', 'UP', [['10:30', 'open'], ['10:45', 'open'], ['11:30', 'win']]), '2026-10-14', '11:00')
    expect(result(bars)).toEqual([['10:30', '11:00'], ['11:30', '11:33']])
    function result(all: readonly OhlcBar[]): string[][] {
      return run(all).trades.map((trade) => [hhmm(trade.signal_time), hhmm(trade.exit_time)])
    }
  })

  it('stops the day at its loss limit exactly — net × 10⁴ ≤ −opening × limit, on the unrounded loss (−1.1471 %)', () => {
    const bars = dayOf('2026-10-14', 'UP', [['10:30', 'loss'], ['11:00', 'win']])
    const three = { ...SIGNAL1_PYRAMID, maxTradesPerDay: 3 }
    expect(run(bars, { ...three, dayStopBp: 114 }).trades.map((trade) => trade.net_minor)).toEqual([LOSS])
    expect(run(bars, { ...three, dayStopBp: 115 }).trades.map((trade) => trade.net_minor)).toEqual([LOSS, WIN])
  })

  it('takes nothing when leg 1\'s lots are under the minimum', () => {
    expect(run(dayOf('2026-10-14', 'UP', [['10:30', 'win']]), { ...SIGNAL1_PYRAMID, startBalanceMinor: 10_000 }).trades).toEqual([])
  })
})

describe('the account across days', () => {
  it('sizes each day from its own opening balance, and compounds', () => {
    const result = run([...dayOf('2026-10-14', 'UP', [['10:30', 'loss']]), ...dayOf('2026-10-15', 'UP', [['10:30', 'win'], ['11:00', 'win']])])
    expect(result.trades.map((trade) => [trade.day, trade.day_open_minor])).toEqual([
      ['2026-10-14', 1_000_000], ['2026-10-15', 1_000_000 + LOSS], ['2026-10-15', 1_000_000 + LOSS],
    ])
    expect(result.end_balance_minor).toBe(1_000_000 + LOSS + result.trades[1]!.net_minor + result.trades[2]!.net_minor)
  })

  it('measures max DD close-to-close from the first trading day\'s close, as the reference does', () => {
    // A loss on the first day is no drawdown: the peak starts at that close.
    expect(run([...dayOf('2026-10-14', 'UP', [['10:30', 'loss']]), ...dayOf('2026-10-15', 'UP', [['10:30', 'win']])]).max_dd_bp).toBe(0)
    // A win, then a loss: (peak − close) ÷ peak, truncated to the basis point, with its money beside it.
    const result = run([...dayOf('2026-10-14', 'UP', [['10:30', 'win']]), ...dayOf('2026-10-15', 'UP', [['10:30', 'loss']])])
    const peak = 1_000_000 + WIN
    // The second day opens higher, so leg 1 is 0.46 lot: −(2.186 × 46 + 13.80 + 2.898) = −117.254 → −117.25.
    expect(result.trades.map((trade) => [trade.lots_hundredths, trade.net_minor])).toEqual([[45, WIN], [46, -11_725]])
    expect([result.max_dd_bp, result.max_dd_minor]).toEqual([Math.trunc((11_725 * 10_000) / peak), 11_725])
  })
})
