import { describe, expect, it } from 'vitest'

import type { OhlcBar } from './bars.ts'
import { detectSp2l, sidesFor } from './detect.ts'

/**
 * **The detector at its edges** (SIG-A, D-853) — hand-built bars that sit exactly on each threshold, which the October
 * file never does: there, `≥` and `>` give the same 201 hits. Each rule passes AT its threshold (the script skips on
 * `<`) and fails one tick short of it. And the window, the sides and R4's closed bars.
 *
 * The shape: fourteen calm bars (range 1.000, open = close, so every true range is 1.000), then the signal bar at 10:30
 * and its key bar. Mean prior range 1000 → the signal needs a range of 1500; its body 60 % of that; the gap 10 % of it.
 */

const BASE = 4_000_000
const DAY = Date.UTC(2026, 9, 9) / 1000
const at = (hour: number, minute: number): number => DAY + hour * 3600 + minute * 60

interface Shape {
  readonly signalAt?: number
  readonly range?: number
  readonly body?: number
  readonly gap?: number
}

/** A LONG setup by default; `mirror` turns every price over BASE for the SHORT case. */
function setup({ signalAt = at(10, 30), range = 1500, body = 900, gap = 150 }: Shape = {}, mirror = false): OhlcBar[] {
  const calm = Array.from({ length: 14 }, (_, index): OhlcBar => ({ time: signalAt - (14 - index) * 60, open: BASE, high: BASE + 500, low: BASE - 500, close: BASE }))
  const signal: OhlcBar = { time: signalAt, open: BASE + 100, high: BASE + range, low: BASE, close: BASE + 100 + body }
  const key: OhlcBar = { time: signalAt + 60, open: BASE + 1100, high: BASE + 1200, low: BASE + 500 + gap, close: BASE + 1000 }
  const bars = [...calm, signal, key]
  return mirror ? bars.map((bar) => ({ time: bar.time, open: 2 * BASE - bar.open, high: 2 * BASE - bar.low, low: 2 * BASE - bar.high, close: 2 * BASE - bar.close })) : bars
}

const end = (bars: readonly OhlcBar[]): number => (bars.at(-1)?.time ?? 0) + 60

describe('each rule passes at its threshold and fails one tick short', () => {
  it('finds the LONG at exactly 1.5× the mean range, a 60 % body and a 10 % gap', () => {
    const bars = setup()
    expect(detectSp2l(bars, end(bars))).toEqual([{
      signal_time: at(10, 30), key_time: at(10, 31), side: 'LONG',
      e1_scaled: BASE + 650,
      // pre.low − ATR, ATR = (13 × 1000 + 1500) / 14 = 1035.71… — rounded outward, down for a LONG
      sl_scaled: BASE - 500 - 1036,
      // E1 + 2 × (650 + 500 + 1035.71…) = E1 + 4371.43 → nearest tick
      tp_scaled: BASE + 650 + 4371,
      atr_scaled: 1036,
    }])
  })

  it.each([
    ['range 1499 (under 1.5× the mean)', { range: 1499 }],
    ['body 899 (under 60 %)', { body: 899 }],
    ['gap 149 (under 10 % of the range)', { gap: 149 }],
  ])('finds nothing with a %s', (_, shape) => {
    const bars = setup(shape)
    expect(detectSp2l(bars, end(bars))).toEqual([])
  })

  it('finds the mirrored SHORT on the same thresholds, its stop rounded up', () => {
    const bars = setup({}, true)
    expect(detectSp2l(bars, end(bars))).toEqual([{
      signal_time: at(10, 30), key_time: at(10, 31), side: 'SHORT',
      e1_scaled: BASE - 650, sl_scaled: BASE + 500 + 1036, tp_scaled: BASE - 650 - 4371, atr_scaled: 1036,
    }])
    const short = setup({ gap: 149 }, true)
    expect(detectSp2l(short, end(short))).toEqual([])
  })

  it('skips a setup with no risk, as the script does (`if risk <= 0`) — flat bars meet every ratio at zero', () => {
    const flat = setup().map((bar) => ({ ...bar, open: BASE, high: BASE, low: BASE, close: BASE }))
    expect(detectSp2l(flat, end(flat))).toEqual([])
  })
})

describe('R3 — the same bars at any price level give the same signal', () => {
  // A small setup (a 1.500 signal range): a constant in price units would bind here and not when doubled.
  const mapPrices = (bars: readonly OhlcBar[], f: (price: number) => number): OhlcBar[] =>
    bars.map((bar) => ({ time: bar.time, open: f(bar.open), high: f(bar.high), low: f(bar.low), close: f(bar.close) }))

  it.each([['doubled', 2, 0], ['ten times', 10, 0], ['1000.000 higher', 1, 1_000_000]])('%s', (_, times, plus) => {
    for (const bars of [setup(), setup({}, true), setup({ gap: 149 })]) {
      const moved = detectSp2l(mapPrices(bars, (price) => times * price + plus), end(bars))
      const original = detectSp2l(bars, end(bars))
      expect(moved.map((hit) => [hit.signal_time, hit.side, hit.e1_scaled])).toEqual(original.map((hit) => [hit.signal_time, hit.side, times * hit.e1_scaled + plus]))
    }
  })
})

describe('the window: the signal bar opens 10:30 … 15:10 broker, both inclusive', () => {
  it.each([
    [10, 29, 0], [10, 30, 1], [15, 10, 1], [15, 11, 0],
  ])('a signal bar at %i:%i gives %i hit(s)', (hour, minute, count) => {
    const bars = setup({ signalAt: at(hour, minute) })
    expect(detectSp2l(bars, end(bars))).toHaveLength(count)
  })
})

describe('R4 — only closed bars', () => {
  it('knows the hit only once the key bar has closed: absent at its 59th second, present at its 60th', () => {
    const bars = setup()
    const keyClose = at(10, 32)
    expect(detectSp2l(bars, keyClose - 1)).toEqual([])
    expect(detectSp2l(bars, keyClose)).toHaveLength(1)
  })

  it('never reads the bar still forming: a forming key bar that would complete the pattern finds nothing', () => {
    const bars = setup()
    expect(detectSp2l(bars, at(10, 31) + 30)).toEqual([])
  })
})

describe('the sides the context in force allows (SIG-A §2)', () => {
  it('reads with-direction only on a trend day, both on RANGE or no call', () => {
    expect(sidesFor('UP')).toEqual(['LONG'])
    expect(sidesFor('DOWN')).toEqual(['SHORT'])
    expect(sidesFor('RANGE')).toEqual(['LONG', 'SHORT'])
    expect(sidesFor(null)).toEqual(['LONG', 'SHORT'])
  })

  it('drops the LONG on a DOWN day and keeps it on an UP one', () => {
    const bars = setup()
    expect(detectSp2l(bars, end(bars), sidesFor('DOWN'))).toEqual([])
    expect(detectSp2l(bars, end(bars), sidesFor('UP'))).toHaveLength(1)
  })
})
