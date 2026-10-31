import { describe, expect, it } from 'vitest'

import { m5FromM1, type OhlcBar } from './bars.ts'
import { contextDueAt, contextReadWindow, proposeContext } from './context-proposal.ts'

/**
 * **The 09:30 proposal at its edges** (SIG-A item 1, D-855) — the October file never sits on a threshold, so these do:
 * ratio exactly 0.6 and move exactly 3 ATR are a trend (the script's `>=`), a tick short is RANGE; fewer than 60 M5
 * bars is no label at all; and the M5 bars are built only from buckets that have closed (R4).
 */

const BASE = 100_000
const DAY = Date.UTC(2026, 9, 9) / 1000
const m5At = (index: number): number => DAY + 3600 + index * 300

/** 60 M5 bars climbing `step` each (range and true range `step`): ratio 1, move 60 ATR — an UP day unless changed. */
function climb(count = 60, step = 100): OhlcBar[] {
  return Array.from({ length: count }, (_, index) => ({ time: m5At(index), open: BASE + step * index, high: BASE + step * (index + 1), low: BASE + step * index, close: BASE + step * (index + 1) }))
}

const mapPrices = (bars: readonly OhlcBar[], f: (price: number) => number): OhlcBar[] =>
  bars.map((bar) => ({ time: bar.time, open: f(bar.open), high: f(bar.high), low: f(bar.low), close: f(bar.close) }))

/** One early bar's high stretched to `high` — the window's range grows, the last 14 true ranges do not. */
const withSpike = (bars: OhlcBar[], high: number): OhlcBar[] => bars.map((bar, index) => (index === 10 ? { ...bar, high } : bar))

/** Every price turned over 200 000: the same day, downward. */
const mirrored = (bars: readonly OhlcBar[]): OhlcBar[] => bars.map((bar) => ({ time: bar.time, open: 2 * BASE - bar.open, high: 2 * BASE - bar.low, low: 2 * BASE - bar.high, close: 2 * BASE - bar.close }))

/**
 * 46 flat bars, then 14 that climb 6 each with an 11-tick wick both ways: |close − open| = 84 and each true range 28,
 * so move = 84 / 28 = exactly 3 ATR and ratio = 84 / 106 ≈ 0.79. A 12-tick wick makes it 2.8.
 */
function exactlyThreeAtr(wick: number): OhlcBar[] {
  const bars: OhlcBar[] = Array.from({ length: 46 }, (_, index) => ({ time: m5At(index), open: BASE, high: BASE, low: BASE, close: BASE }))
  for (let step = 0; step < 14; step += 1) {
    const open = BASE + 6 * step
    bars.push({ time: m5At(46 + step), open, high: open + 6 + wick, low: open - wick, close: open + 6 })
  }
  return bars
}

describe('the labels at their thresholds', () => {
  it('reads a steady climb as UP, with its figures', () => {
    expect(proposeContext(climb())).toEqual({ state: 'proposed', label: 'UP', ratio_bp: 10_000, move_atr_hundredths: 6000, m5_bars: 60 })
  })

  it('is UP at exactly ratio 0.6 and RANGE one tick wider', () => {
    expect(proposeContext(withSpike(climb(), BASE + 10_000))).toMatchObject({ label: 'UP', ratio_bp: 6000 })
    expect(proposeContext(withSpike(climb(), BASE + 10_001))).toMatchObject({ label: 'RANGE', ratio_bp: 5999 })
  })

  it('is DOWN at exactly −0.6 and RANGE one tick wider', () => {
    expect(proposeContext(mirrored(withSpike(climb(), BASE + 10_000)))).toMatchObject({ label: 'DOWN', ratio_bp: -6000 })
    expect(proposeContext(mirrored(withSpike(climb(), BASE + 10_001)))).toMatchObject({ label: 'RANGE', ratio_bp: -5999 })
  })

  it('is a trend at exactly 3 ATR and RANGE at 2.8, whatever the ratio', () => {
    expect(proposeContext(exactlyThreeAtr(11))).toMatchObject({ label: 'UP', move_atr_hundredths: 300 })
    expect(proposeContext(exactlyThreeAtr(12))).toMatchObject({ label: 'RANGE', move_atr_hundredths: 280 })
  })

  it('keeps the stored ratio on the label\'s side of 0.6: 0.59994 is stored 5999, never rounded up to 6000', () => {
    // move 60 000 over a range of 100 001: 5999.94 ten-thousandths, RANGE.
    expect(proposeContext(withSpike(climb(60, 1000), BASE + 100_001))).toMatchObject({ label: 'RANGE', ratio_bp: 5999 })
  })

  it('is RANGE with a ratio of 0 when the window never moved (the script: `if h > l else 0`)', () => {
    const flat = climb().map((bar) => ({ ...bar, open: BASE, high: BASE, low: BASE, close: BASE }))
    expect(proposeContext(flat)).toEqual({ state: 'proposed', label: 'RANGE', ratio_bp: 0, move_atr_hundredths: 0, m5_bars: 60 })
  })
})

describe('R3 — the same day at any price level gives the same proposal', () => {
  // Small days on purpose: a constant in price units ("a move of at least 10.000") would bind here and not when doubled.
  const days = [climb(), withSpike(climb(), BASE + 10_000), withSpike(climb(), BASE + 10_001), exactlyThreeAtr(11), exactlyThreeAtr(12), mirrored(withSpike(climb(), BASE + 10_000))]

  it.each([
    ['doubled', (price: number) => 2 * price],
    ['ten times', (price: number) => 10 * price],
    ['1000.000 higher', (price: number) => price + 1_000_000],
  ])('%s', (_, f) => {
    for (const day of days) expect(proposeContext(mapPrices(day, f))).toEqual(proposeContext(day))
  })
})

describe('missing bars → no label, never a guess', () => {
  it('says unknown with 59 M5 bars and proposes with 60', () => {
    expect(proposeContext(climb(59))).toEqual({ state: 'unknown', m5_bars: 59 })
    expect(proposeContext(climb(60))).toMatchObject({ state: 'proposed' })
    expect(proposeContext([])).toEqual({ state: 'unknown', m5_bars: 0 })
  })
})

describe('the window and R4', () => {
  it('reads 01:00 to 09:29 and is due at 09:30 broker', () => {
    expect(contextReadWindow(DAY)).toEqual({ from: DAY + 3600, to: DAY + 9 * 3600 + 29 * 60 })
    expect(contextDueAt(DAY)).toBe(DAY + 9 * 3600 + 30 * 60)
  })

  it('builds an M5 bar from its M1 bars — first open, highest high, lowest low, last close', () => {
    const m1: OhlcBar[] = [
      { time: DAY + 600, open: 10, high: 14, low: 9, close: 12 },
      { time: DAY + 660, open: 12, high: 20, low: 11, close: 18 },
      { time: DAY + 840, open: 18, high: 19, low: 5, close: 7 },
      { time: DAY + 900, open: 7, high: 8, low: 6, close: 8 },
    ]
    expect(m5FromM1(m1, DAY + 1200)).toEqual([
      { time: DAY + 600, open: 10, high: 20, low: 5, close: 7 },
      { time: DAY + 900, open: 7, high: 8, low: 6, close: 8 },
    ])
  })

  it('drops the M5 bucket whose minutes are not all over: 09:25 is used from 09:30, not at 09:29:59', () => {
    const m1: OhlcBar[] = [{ time: DAY + 9 * 3600 + 25 * 60, open: 1, high: 2, low: 1, close: 2 }]
    expect(m5FromM1(m1, contextDueAt(DAY) - 1)).toEqual([])
    expect(m5FromM1(m1, contextDueAt(DAY))).toHaveLength(1)
  })
})
