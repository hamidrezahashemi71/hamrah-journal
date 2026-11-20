import type { ReadableStorage, WritableStorage } from '../../app/language.ts'
import { brokerStampIso } from '../../../shared/broker-clock.ts'
import { formatScaled } from '../../../shared/price.ts'
import type { Signal } from '../../../shared/schemas/signal.ts'
import { localDateTime } from '../../../shared/time.ts'

/**
 * **A shadow signal as a row of «سیگنال‌های امروز (سایه)»** (SIG-A, D-856). Pure.
 *
 * The time is his clock's, as every time on the day view; the signal bar's minute on the broker's clock — the one on his
 * MetaTrader chart, and the reference's `signal_t` — is the row's tooltip. Prices at the scale they were stored at.
 */
export interface SignalRowView {
  readonly id: string
  readonly time: string
  readonly brokerTime: string
  readonly side: Signal['side']
  readonly e1: string
  readonly sl: string
  readonly tp: string
  /** WITH on an UP or DOWN day (only with-direction signals are kept there), else the day's RANGE or NONE. */
  readonly context: 'WITH' | 'RANGE' | 'NONE'
  /** A release within ±15 min; none; or not known — the calendar unread — which is never shown as "none" (D-859). */
  readonly news: 'BLOCKED' | 'CLEAR' | 'UNKNOWN'
}

export function signalRowView(signal: Signal): SignalRowView {
  const instant = new Date((signal.signal_time - signal.broker_offset_minutes * 60) * 1000).toISOString()
  const price = (scaled: number): string => formatScaled(scaled, signal.price_scale)
  return {
    id: signal.id,
    time: localDateTime(instant).slice(11, 16),
    brokerTime: brokerStampIso(signal.signal_time).slice(11, 16),
    side: signal.side,
    e1: price(signal.e1_scaled),
    sl: price(signal.sl_scaled),
    tp: price(signal.tp_scaled),
    context: signal.context_in_force === 'UP' || signal.context_in_force === 'DOWN' ? 'WITH' : signal.context_in_force,
    news: signal.news_blocked === null ? 'UNKNOWN' : signal.news_blocked === 1 ? 'BLOCKED' : 'CLEAR',
  }
}

/**
 * **Newest first** (UX-11 item 29, his words: "today 12:01 is on top and 14:05 at the bottom" — the order he wants
 * reversed): the latest minute on top. The server keeps minute order for its other readers; only the box turns it.
 */
export function newestFirst(signals: readonly Signal[]): Signal[] {
  return [...signals].sort((a, b) => b.signal_time - a.signal_time || a.symbol.localeCompare(b.symbol))
}

/** Whether the box is open — per browser, under its own key. **Folded by default** (SIG-A §5): a record, never a call. */
export const SIGNALS_STORAGE_KEY = 'hamrah.signalsBox'

export function readSignalsOpen(storage: () => ReadableStorage): boolean {
  try {
    return storage().getItem(SIGNALS_STORAGE_KEY) === 'open'
  } catch {
    return false
  }
}

export function writeSignalsOpen(storage: () => WritableStorage, open: boolean): void {
  try {
    storage().setItem(SIGNALS_STORAGE_KEY, open ? 'open' : 'folded')
  } catch {
    // The browser refused: the box still opens or folds, and is folded again on the next load.
  }
}
