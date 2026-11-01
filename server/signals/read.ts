import type { SignalReading } from '../../shared/schemas/signal.ts'
import type { OhlcBar } from '../../shared/sp2l/bars.ts'
import type { OhlcBarsSource } from '../terminal/bars-source.ts'

/**
 * **One window of MetaTrader's M1 bars with their open and close, for SIG-A** (D-852) — or why there are none.
 *
 * The connector's answer is held to D-477's rules, as the morning pack holds it: a bar outside the window asked for, or
 * prices at a scale that is not the instrument's, refuse the answer whole — a bar is never re-scaled or trimmed into
 * shape. Both bounds are inclusive, broker clock.
 */
export type WindowRead =
  | { readonly ok: true; readonly bars: readonly OhlcBar[] }
  /** `misScaled`: MetaTrader prices the symbol at another scale than the journal's instrument — "unpriced" (BRK-1, D-872). */
  | { readonly ok: false; readonly reading: Exclude<SignalReading, 'OK' | 'IDLE'>; readonly misScaled?: true }

export async function readWindow(source: OhlcBarsSource, symbol: string, priceScale: number, from: number, to: number): Promise<WindowRead> {
  const reading = await source.readOhlcBars(symbol, from, to)
  if (reading.state === 'absent' && reading.reason === 'old_connector') return { ok: false, reading: 'OLD_CONNECTOR' }
  if (reading.state !== 'present') return { ok: false, reading: 'UNAVAILABLE' }
  const { snapshot } = reading
  if (snapshot.price_scale !== priceScale) return { ok: false, reading: 'UNAVAILABLE', misScaled: true }
  if (snapshot.bars.some((bar) => bar.time < from || bar.time > to)) return { ok: false, reading: 'UNAVAILABLE' }
  return {
    ok: true,
    bars: snapshot.bars.map((bar) => ({ time: bar.time, open: bar.open_scaled, high: bar.high_scaled, low: bar.low_scaled, close: bar.close_scaled })),
  }
}
