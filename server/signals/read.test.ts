import { describe, expect, it } from 'vitest'

import type { OhlcBarsReading } from '../terminal/bars-source.ts'
import { readWindow } from './read.ts'

/**
 * **One window of bars for SIG-A, held to D-477's rules** (D-852): an answer is taken whole or refused whole — a bar
 * outside the window asked for, or prices at another scale, are never trimmed or re-scaled into shape.
 */
const FROM = 1_791_286_560
const bar = (time: number) => ({ time, open_scaled: 4_160_500, high_scaled: 4_161_200, low_scaled: 4_159_850, close_scaled: 4_160_900 })
const answering = (reading: OhlcBarsReading) => ({ readOhlcBars: () => Promise.resolve(reading) })
const present = (bars: ReturnType<typeof bar>[], priceScale = 1000): OhlcBarsReading => ({ state: 'present', snapshot: { symbol: 'XAUUSD', timeframe: 'M1', price_scale: priceScale, bars } })

describe('readWindow', () => {
  it('turns the connector\'s bars into the detector\'s', async () => {
    expect(await readWindow(answering(present([bar(FROM)])), 'XAUUSD', 1000, FROM, FROM + 60)).toEqual({
      ok: true, bars: [{ time: FROM, open: 4_160_500, high: 4_161_200, low: 4_159_850, close: 4_160_900 }],
    })
  })

  it.each([
    ['a bar before the window', present([bar(FROM - 60), bar(FROM)])],
    ['a bar after the window', present([bar(FROM), bar(FROM + 120)])],
    ['no terminal', { state: 'absent', reason: 'terminal' } as const],
    ['an answer it could not read', { state: 'unreadable', detail: 'x' } as const],
  ])('refuses the answer whole: %s', async (_, reading) => {
    expect(await readWindow(answering(reading), 'XAUUSD', 1000, FROM, FROM + 60)).toEqual({ ok: false, reading: 'UNAVAILABLE' })
  })

  it("refuses prices at another scale than the instrument's whole, and says it is the scale — unpriced (BRK-1, D-872)", async () => {
    expect(await readWindow(answering(present([bar(FROM)], 100)), 'XAUUSD', 1000, FROM, FROM + 60)).toEqual({ ok: false, reading: 'UNAVAILABLE', misScaled: true })
  })

  it('says OLD_CONNECTOR for a connector from before ohlc=1', async () => {
    expect(await readWindow(answering({ state: 'absent', reason: 'old_connector' }), 'XAUUSD', 1000, FROM, FROM + 60)).toEqual({ ok: false, reading: 'OLD_CONNECTOR' })
  })
})
