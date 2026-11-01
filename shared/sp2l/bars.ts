/**
 * **The bars SP2L reads, and the one rule about them: a bar is used only once it has closed** (SIG-A, D-853; RESEARCH_RULES
 * R4). Pure.
 *
 * A bar is MetaTrader's own, from the connector's `GET /bars?ohlc=1` (D-852): bid prices at the instrument's scale, and its
 * opening minute on the BROKER's clock — seconds since the epoch as if that wall clock were UTC, the clock a deal's stamp
 * is on (`broker-day.ts`). Bars arrive in ascending time, as the connector sorts them, and every function here keeps
 * that order.
 *
 * R4: a bar labelled `T` on a timeframe of `N` seconds completes at `T + N`, and nothing built from it may be used before
 * then. The M1 bar MetaTrader is still forming, and the M5 bucket whose minutes are not all over, are dropped here — so
 * no caller can hand the detector or the context a bar from the future by asking for "up to now".
 */

export interface OhlcBar {
  /** The bar's opening minute, broker clock, whole seconds. */
  readonly time: number
  readonly open: number
  readonly high: number
  readonly low: number
  readonly close: number
}

export const M1_SECONDS = 60
export const M5_SECONDS = 300

/** The bars that have closed by `brokerNow`: `time + size ≤ brokerNow`. */
export function closedOnly(bars: readonly OhlcBar[], brokerNow: number, size: number = M1_SECONDS): readonly OhlcBar[] {
  return bars.filter((bar) => bar.time + size <= brokerNow)
}

/**
 * **The bars MetaTrader has finished — those a later bar follows** (R4 without trusting a clock; `data-integrity-reviewer`
 * on SIG-A, D-859). A clock says when a minute ends; it cannot say whether the broker's last tick of it has arrived —
 * the journal's offset is a quarter-hour figure with up to a minute of residual, and MetaTrader returns the bar still
 * forming when a window reaches its minute. Ticks come in time order, so once the market has printed in a later minute
 * the earlier bar can change no more. Read a window through the minute now forming and keep all but its last bar: a bar
 * that really was complete is taken on the next look, never a bar that was not.
 */
export function settledOnly(bars: readonly OhlcBar[]): readonly OhlcBar[] {
  return bars.slice(0, -1)
}

/**
 * **M5 from M1, as `pandas.resample('5min')` builds it in the reference scripts** (`pyramid_run.py`): buckets of 300
 * seconds counted from the broker's midnight, the first bar's open, the highest high, the lowest low, the last bar's close;
 * a bucket with no bar is no bar (pandas' `dropna`). Only buckets that have closed by `brokerNow` — every minute of the
 * bucket over, R4 — are returned; the M1 bars inside such a bucket are then closed too.
 */
export function m5FromM1(m1: readonly OhlcBar[], brokerNow: number): readonly OhlcBar[] {
  return closedOnly(bucketsOf(m1), brokerNow, M5_SECONDS)
}

/**
 * **The M5 bars MetaTrader has finished, from a window read through the minute now forming** — R4 without trusting a
 * clock, as `settledOnly` is for M1 (SIG-A engine, D-860). A bucket counts only once the market has printed in a minute
 * at or after its end: then every M1 bar in it is one a later bar follows, so none can change. The bucket the last bar
 * read falls in is never returned — that bar may be the one still forming.
 */
export function settledM5FromM1(raw: readonly OhlcBar[]): readonly OhlcBar[] {
  const last = raw.at(-1)
  return last === undefined ? [] : bucketsOf(raw).filter((bucket) => bucket.time + M5_SECONDS <= last.time)
}

function bucketsOf(m1: readonly OhlcBar[]): OhlcBar[] {
  const buckets: OhlcBar[] = []
  for (const bar of m1) {
    const start = bar.time - (((bar.time % M5_SECONDS) + M5_SECONDS) % M5_SECONDS)
    const last = buckets.at(-1)
    if (last?.time === start) {
      buckets[buckets.length - 1] = { time: start, open: last.open, high: Math.max(last.high, bar.high), low: Math.min(last.low, bar.low), close: bar.close }
    } else {
      buckets.push({ time: start, open: bar.open, high: bar.high, low: bar.low, close: bar.close })
    }
  }
  return buckets
}

/**
 * **The true range of the bar at `index`**: the largest of its range and its distances from the previous bar's close.
 * The first bar of a series has no previous close and its range stands alone — exactly what the reference's
 * `concat([h − l, |h − c₋₁|, |l − c₋₁|]).max(axis=1)` gives, since pandas skips the missing value.
 */
export function trueRange(bars: readonly OhlcBar[], index: number): number {
  const bar = bars[index] as OhlcBar
  const previous = bars[index - 1]
  if (previous === undefined) return bar.high - bar.low
  return Math.max(bar.high - bar.low, Math.abs(bar.high - previous.close), Math.abs(bar.low - previous.close))
}

/**
 * **Σ of the true ranges of the `n` bars ending at `end`** — ATR(n) × n, kept whole so that every comparison with it is
 * integer arithmetic (the reference's `rolling(n).mean()`, without its division). Null when fewer than `n` bars end there.
 */
export function trueRangeSum(bars: readonly OhlcBar[], end: number, n: number): number | null {
  if (end - n + 1 < 0 || end >= bars.length) return null
  let sum = 0
  for (let index = end - n + 1; index <= end; index += 1) sum += trueRange(bars, index)
  return sum
}
