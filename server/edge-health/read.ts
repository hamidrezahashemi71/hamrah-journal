import { brokerDayOfUnix, DAY_SECONDS } from '../../shared/broker-day.ts'
import { edgeWindow, type EdgeWindow } from '../../shared/edge-health/window.ts'
import { SIGNAL1_PYRAMID, type Signal1Pyramid } from '../../shared/edge-health/params.ts'
import type { SignalReading } from '../../shared/schemas/signal.ts'
import { closedOnly, M1_SECONDS, type OhlcBar } from '../../shared/sp2l/bars.ts'
import type { OhlcBarsSource } from '../terminal/bars-source.ts'
import { readWindow } from '../signals/read.ts'

/**
 * **The window's M1 bars from MetaTrader's own history** (the owner's plan-mode ruling R1 of 2026-11-02: the recorder
 * stores no bars; this is SIG-A's path, `GET /bars?ohlc=1`, the allow-list unchanged). D-888.
 *
 * Read back from the week's Saturday a week at a time — each answer held to `readWindow`'s rules, closed bars only
 * (R4: every bar is of a day before the Saturday) — until 61 days with bars are in hand, or ~18 weeks have been asked.
 * **Any answer refused, or a history too short, is no window at all** — the brief's "missing history → absent, never
 * guessed": never a row from part of the 60 days.
 */
export const CHUNK_DAYS = 7
export const MAX_CHUNKS = 18

export type HistoryRead =
  | { readonly ok: true; readonly window: EdgeWindow; readonly bars: readonly OhlcBar[] }
  | { readonly ok: false; readonly reason: Exclude<SignalReading, 'OK' | 'IDLE'> | 'SHORT' }

export async function readHistory(source: OhlcBarsSource, symbol: string, priceScale: number, weekStart: number, rules: Signal1Pyramid = SIGNAL1_PYRAMID): Promise<HistoryRead> {
  let bars: readonly OhlcBar[] = []
  for (let chunk = 0; chunk < MAX_CHUNKS; chunk += 1) {
    const to = weekStart - chunk * CHUNK_DAYS * DAY_SECONDS - M1_SECONDS
    const from = weekStart - (chunk + 1) * CHUNK_DAYS * DAY_SECONDS
    const answer = await readWindow(source, symbol, priceScale, from, to)
    if (!answer.ok) return { ok: false, reason: answer.reading }
    bars = [...closedOnly(answer.bars, weekStart), ...bars]
    const window = edgeWindow([...new Set(bars.map((bar) => brokerDayOfUnix(bar.time)))], weekStart, rules)
    if (window !== null) return { ok: true, window, bars: bars.filter((bar) => brokerDayOfUnix(bar.time) >= window.from) }
  }
  return { ok: false, reason: 'SHORT' }
}
