import type { ReadableStorage, WritableStorage } from '../../app/language.ts'
import type { Words } from '../../app/locale/words.ts'
import type en from './locale/en.ts'
import { brokerStampIso } from '../../../shared/broker-clock.ts'
import { formatScaled } from '../../../shared/price.ts'
import type { SignalHistoryRow, SignalVerdict } from '../../../shared/schemas/signal-history.ts'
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

/** Hundredths of R as the trade card prints them (`signedR`) — `+2.20R`, `−1.00R`, `0.00R`. */
export const signedR = (hundredths: number): string =>
  `${hundredths < 0 ? '−' : hundredths > 0 ? '+' : ''}${formatScaled(Math.abs(hundredths), 100)}R`

/** The word a verdict is shown by (SIG-HIST-1, D-1075): the walk's outcome, else why there is none. */
export type VerdictWord =
  | { readonly what: 'outcome'; readonly outcome: Extract<SignalVerdict, { state: 'JUDGED' }>['outcome'] }
  | { readonly what: 'verdict'; readonly verdict: 'OPEN' | 'NOT_JUDGED' | 'NO_BAR' | 'NO_SIZE' }

export function verdictWord(verdict: SignalVerdict): VerdictWord {
  if (verdict.state === 'JUDGED') return { what: 'outcome', outcome: verdict.outcome }
  if (verdict.state === 'UNWALKABLE') return { what: 'verdict', verdict: verdict.reason === 'NO_SIZE' ? 'NO_SIZE' : 'NOT_JUDGED' }
  return { what: 'verdict', verdict: verdict.state }
}

export type SummaryPart = 'TARGET' | 'STOP' | 'BE' | 'TIME' | 'UNFILLED' | 'OPEN' | 'NOT_JUDGED'
const SUMMARY_ORDER: readonly SummaryPart[] = ['TARGET', 'STOP', 'BE', 'TIME', 'UNFILLED', 'OPEN', 'NOT_JUDGED']

export interface DaySummary {
  readonly signals: number
  /** Each outcome that occurs, in a fixed order, with its count — a zero is left out. */
  readonly parts: readonly (readonly [SummaryPart, number])[]
  readonly taken: number
}

/** **The line on top of the day's list**: «13 سیگنال · 4 تارگت · 5 استاپ · 2 پر نشد · گرفته‌شده 1» (his example). */
export function daySummary(signals: readonly Signal[], history: readonly SignalHistoryRow[]): DaySummary {
  const counts = new Map<SummaryPart, number>()
  for (const row of history) {
    const word = verdictWord(row.verdict)
    const part: SummaryPart = word.what === 'outcome' ? word.outcome : word.verdict === 'OPEN' ? 'OPEN' : 'NOT_JUDGED'
    counts.set(part, (counts.get(part) ?? 0) + 1)
  }
  return {
    signals: signals.length,
    parts: SUMMARY_ORDER.flatMap((part) => { const n = counts.get(part) ?? 0; return n === 0 ? [] : [[part, n] as const] }),
    taken: history.filter((row) => row.action === 'TAKEN').length,
  }
}

/** The summary in his words: «13 سیگنال · 4 تارگت · … · گرفته‌شده 1» — the day's box and «آمار»'s section say it alike. */
export function summaryText(words: Words<typeof en>['summary'], summary: DaySummary): string {
  return words.line([
    words.signals(String(summary.signals)),
    ...summary.parts.map(([part, n]) => words[part](String(n))),
    ...(summary.taken > 0 ? [words.taken(String(summary.taken))] : []),
  ])
}
