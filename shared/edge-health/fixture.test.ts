import { describe, expect, it } from 'vitest'

import { brokerStampIso } from '../broker-clock.ts'
import { brokerDayOfUnix } from '../broker-day.ts'
import type { InstrumentSpec } from '../risk.ts'
import { floorDiv } from '../sp2l/params.ts'
import { BP, HUNDREDTHS } from './params.ts'
import { dayDirections, runEdge, type EdgeRun, type EdgeTrade } from './run.ts'
import {
  FILES, MICRO, PRICE_SCALE, readBars, readReferenceContexts, readReferenceDays, readReferenceTrades, sha256Of, spreadAtRow,
  type ReferenceTrade,
} from './fixtures/read-fixtures.ts'

/**
 * **The fixture is the law** (SIG-C, D-886 — SIG-A's standard, D-854). His two FeneFX exports through the journal's walk
 * must give exactly the trades his `pyramid_run.py 2.0 1.0 0.5 2` gave — `pyr_rr2.0_max2`, 26 trades over 53 days — and,
 * as a second slice it was not built on, his October file alone (4 trades). A difference is a defect in the walk, never
 * a tuning of these files or a widened bound.
 *
 * **What may differ, and by how much — derived, not fitted.** Every decision is compared exactly: the trade list, each
 * minute (signal, fill, exit, leg 2), the outcome, the lots of both legs, E1. The prices the reference derives as floats
 * are the detector's rounded ticks here (D-853): the SL within one tick, never inside the rule's (outward); the TP — the
 * nearest tick of E1 ± 2R on that stop — within two; leg 2's price E1 ± 1R within one. So money can differ only by what
 * those ticks are worth at the trade's lots, plus a half minor unit for each of our two legs and for the reference's own
 * printed cents: that bound is computed for each trade from its own prices and lots, and R's from it.
 */

const XAUUSD: InstrumentSpec = { price_scale: PRICE_SCALE, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1 }
const TICK_IN_MICRO = MICRO / PRICE_SCALE
const minute = (time: number): string => brokerStampIso(time).replace('T', ' ').slice(0, 16)
const micro = (scaled: number): number => scaled * TICK_IN_MICRO

function runOn(files: readonly URL[]): EdgeRun {
  const { bars, spreads } = readBars(files)
  return runEdge({ bars, instrument: XAUUSD, spreadAt: spreadAtRow(spreads) })
}

/** What our net may differ from his by, in minor units: the ticks above at the trade's lots, and three half-units. */
function moneyBound(ours: EdgeTrade, his: ReferenceTrade): number {
  const sign = ours.side === 'LONG' ? 1 : -1
  const exitDiff = Math.abs(micro(ours.exit_scaled) - his.exit_micro)
  const addDiff = Math.abs(micro(2 * ours.e1_scaled - ours.sl_scaled) - (micro(his.e1_scaled) + sign * his.risk_micro))
  // Leg 2 leaves at the target (as leg 1 does), at E1 (exact) or at a bar's open (exact).
  const exit2Diff = ours.outcome === 'TARGET' ? exitDiff : 0
  const valueMicro = ours.lots_hundredths * exitDiff + ours.lots2_hundredths * (addDiff + exit2Diff)
  // micro-price × hundredths × minor per unit per lot ÷ (MICRO × 100) = minor; rounded up, then the three halves.
  return floorDiv(valueMicro * XAUUSD.value_per_unit_minor + MICRO * HUNDREDTHS - 1, MICRO * HUNDREDTHS) + 2
}

function expectSameTrades(ours: readonly EdgeTrade[], his: readonly ReferenceTrade[]): void {
  const decisions = (trade: EdgeTrade | ReferenceTrade): string => [
    trade.day, trade.side, minute(trade.signal_time), minute(trade.fill_time), minute(trade.exit_time), trade.outcome,
    'leg2_time' in trade && trade.leg2_time !== null ? minute(trade.leg2_time) : '-', trade.lots_hundredths, trade.lots2_hundredths, trade.e1_scaled,
  ].join(' ')
  expect(ours.map(decisions)).toEqual(his.map(decisions))
  ours.forEach((trade, index) => {
    const reference = his[index] as ReferenceTrade
    const outward = trade.side === 'LONG' ? reference.sl_micro - micro(trade.sl_scaled) : micro(trade.sl_scaled) - reference.sl_micro
    // His float is read truncated to the millionth (`4157.509999999999` → …509999), so "never inside" allows that one unit.
    expect(outward, `${minute(trade.signal_time)} SL outward, within one tick`).toBeGreaterThanOrEqual(-1)
    expect(outward).toBeLessThan(TICK_IN_MICRO)
    expect(Math.abs(micro(trade.tp_scaled) - reference.tp_micro), `${minute(trade.signal_time)} TP within two ticks`).toBeLessThanOrEqual(2 * TICK_IN_MICRO)
    const bound = moneyBound(trade, reference)
    expect(Math.abs(trade.net_minor - reference.net_minor), `${minute(trade.signal_time)} net within ${String(bound)} minor`).toBeLessThanOrEqual(bound)
    // R = net ÷ 1 % of the day's opening: the money bound moves it by bound·10⁴/open hundredths, and each side rounds once.
    const rDiff = Math.abs(trade.r_hundredths - reference.r_hundredths)
    expect((rDiff - 1) * trade.day_open_minor, `${minute(trade.signal_time)} R`).toBeLessThanOrEqual(bound * BP)
  })
}

describe('his pyramid run, Aug 4 → Oct 21 — the fixture is the law (SIG-C, D-886)', () => {
  it('reads his files byte for byte', () => {
    expect(sha256Of(FILES.augSep)).toBe('c4678309564049047065137927bbe2746b722f4204acf0641a1dd2f5c3ad6193')
    expect(sha256Of(FILES.october)).toBe('8003fdec7af9e110bd901eec77f9082ad07c66811e893412bb679abe2366d23c')
    expect(sha256Of(FILES.trades)).toBe('0cb341d11c06272eb06329d9243bbba71c41f77144f4eb8ebc6a39f9ae4abcef')
    expect(sha256Of(FILES.days)).toBe('2bee1a4748688398516ac1df501dca525b1f2761ac6a1ed2c478bfc8577def5e')
    expect(sha256Of(FILES.contexts)).toBe('a57c490c93d996f96a42d082382d52929b61b3fe147ffe5dcc44ebe13104c569')
    expect(sha256Of(FILES.octTrades)).toBe('e9644eaede29343921e607ac5734081dc25e618ec2bed250ea6601bd7c1dc872')
    expect(sha256Of(FILES.octDays)).toBe('9910bb3f9132b5bbb55af84734cb6bd41e63fe56a34dacb1db85b4bb8645d70c')
  })

  const run = runOn([FILES.augSep, FILES.october])
  const his = readReferenceTrades(FILES.trades)

  it('labels the 53 days at 09:30 as his run did — 13 trend days', () => {
    const { bars } = readBars([FILES.augSep, FILES.october])
    const labels = [...dayDirections(bars)].map(([day, side]) => `${day} ${side === 'LONG' ? 'UP' : side === 'SHORT' ? 'DOWN' : 'TR'}`)
    expect(labels).toEqual(readReferenceContexts().map((row) => `${row.day} ${row.ctx}`))
    expect([run.days, run.trend_days]).toEqual([53, 13])
  })

  it('takes exactly his 26 trades — every minute, outcome and lot the same; prices and money within their ticks', () => {
    expect(his).toHaveLength(26)
    expectSameTrades(run.trades, his)
  })

  it('closes each trading day where his account did, within the trades\' bounds — and its max drawdown is his', () => {
    const days = readReferenceDays(FILES.days)
    const closes = new Map<string, number>()
    for (const trade of run.trades) closes.set(trade.day, (closes.get(trade.day) ?? trade.day_open_minor) + trade.net_minor)
    expect([...closes.keys()]).toEqual(days.map((day) => day.day))
    // Each day's close carries every earlier trade's difference: its bound is their sum.
    let drift = 0
    for (const day of days) {
      run.trades.forEach((trade, index) => { if (trade.day === day.day) drift += moneyBound(trade, his[index] as ReferenceTrade) })
      expect(Math.abs((closes.get(day.day) ?? 0) - day.balance_minor), day.day).toBeLessThanOrEqual(drift)
    }
    // His RESULTS.md: "Max equity drawdown (close-to-close) 3.6 %", from these closes: the same formula on his balances.
    let peak = 0
    let worst = 0
    for (const day of days) {
      peak = Math.max(peak, day.balance_minor)
      worst = Math.max(worst, floorDiv((peak - day.balance_minor) * BP, peak))
    }
    expect(Math.abs(run.max_dd_bp - worst)).toBeLessThanOrEqual(1)
    // His "3.6 %" is the same figure rounded to one place.
    expect(run.max_dd_bp).toBeGreaterThanOrEqual(355)
    expect(run.max_dd_bp).toBeLessThan(365)
  })

  it('sums R by the signal\'s hour as his RESULTS.md does: {10: 0.9, 11: 15.2, 12: −2.0, 13: 2.1}', () => {
    const hourOf = (time: number): number => Number(minute(time).slice(11, 13))
    const hisByHour = new Map<number, { trades: number; r: number }>()
    for (const trade of his) {
      const row = hisByHour.get(hourOf(trade.signal_time)) ?? { trades: 0, r: 0 }
      hisByHour.set(hourOf(trade.signal_time), { trades: row.trades + 1, r: row.r + trade.r_hundredths })
    }
    const hours = [...hisByHour].sort(([a], [b]) => a - b)
    expect(run.by_hour.map((row) => [row.hour, row.trades])).toEqual(hours.map(([hour, row]) => [hour, row.trades]))
    // His own sums, rounded to tenths as RESULTS.md prints them.
    expect(hours.map(([hour, row]) => [hour, Math.round(row.r / 10)])).toEqual([[10, 9], [11, 152], [12, -20], [13, 21]])
    for (const row of run.by_hour) {
      const bound = run.trades.reduce((sum, trade, index) =>
        sum + (hourOf(trade.signal_time) === row.hour ? 1 + floorDiv(moneyBound(trade, his[index] as ReferenceTrade) * BP, trade.day_open_minor) + 1 : 0), 0)
      expect(Math.abs(row.sum_r_hundredths - (hisByHour.get(row.hour)?.r ?? 0)), `hour ${String(row.hour)}`).toBeLessThanOrEqual(bound)
    }
    expect(brokerDayOfUnix(run.trades[0]?.signal_time ?? 0)).toBe('2026-08-05')
  })
})

describe('his October file alone — a second slice the walk was not built on', () => {
  it('takes exactly his 4 trades on 2 trend days of 13', () => {
    const run = runOn([FILES.october])
    expect([run.days, run.trend_days]).toEqual([13, 2])
    const his = readReferenceTrades(FILES.octTrades)
    expect(his).toHaveLength(4)
    expectSameTrades(run.trades, his)
    expect(readReferenceDays(FILES.octDays).map((day) => day.day)).toEqual([...new Set(run.trades.map((trade) => trade.day))])
  })
})
