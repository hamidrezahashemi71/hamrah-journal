import type { BarsRangeAnswer } from '../../../shared/schemas/bars-range.ts'
import type { Signal } from '../../../shared/schemas/signal.ts'

/**
 * **Item 29's line: has the price already reached E1, SL or TP since the signal?** (UX-11 item 29, his note; SIG-HIST-1
 * item 5, D-1077). Pure. The press never refuses — the plan opens as always; this only says what the bars say.
 *
 * - **The minutes**: from the first bar after the key bar — when the signal could first be seen, and the first bar the
 *   rule's limit waits on — through the press's own broker minute, the forming one included (it has traded).
 * - **"Reached"** by the walk's own comparisons (`walk.ts`): for a LONG, E1 when the low touched it, SL when the low did,
 *   TP when the high did; mirrored for a SHORT. A high and a low cannot say which came first, nor whether a close beyond
 *   the stop would have cancelled the limit — so the line says "reached", never "filled".
 */
export type Level = 'E1' | 'SL' | 'TP'

/** The broker minutes to read, or null when there is nothing yet (the press before the key bar's close). */
export function sinceWindow(signal: Pick<Signal, 'signal_time' | 'broker_offset_minutes'>, nowMs: number): { readonly from: number; readonly to: number } | null {
  const from = signal.signal_time + 2 * 60
  const brokerNow = Math.floor(nowMs / 1000) + signal.broker_offset_minutes * 60
  const to = brokerNow - (brokerNow % 60)
  return to < from ? null : { from, to }
}

/** The levels reached, E1 · SL · TP in that order — or null when the answer holds no figure (not read: said apart). */
export function reachedSince(signal: Pick<Signal, 'side' | 'e1_scaled' | 'sl_scaled' | 'tp_scaled' | 'price_scale'>, answer: BarsRangeAnswer): Level[] | null {
  if (answer.state !== 'present') return null
  // Compared at the finer of the two scales, each a power of ten: every value is multiplied by a whole factor, never divided.
  const scale = Math.max(answer.price_scale, signal.price_scale)
  const [bars, own] = [scale / answer.price_scale, scale / signal.price_scale]
  if (!Number.isInteger(bars) || !Number.isInteger(own)) return null
  const [high, low] = [answer.high_scaled * bars, answer.low_scaled * bars]
  const [e1, sl, tp] = [signal.e1_scaled * own, signal.sl_scaled * own, signal.tp_scaled * own]
  const long = signal.side === 'LONG'
  const reached: [Level, boolean][] = [['E1', long ? low <= e1 : high >= e1], ['SL', long ? low <= sl : high >= sl], ['TP', long ? high >= tp : low <= tp]]
  return reached.filter(([, yes]) => yes).map(([level]) => level)
}

/** The plan's text: the signal's own line, and under it what was reached by the press — nothing when nothing was. */
export function planText(first: string, reached: readonly Level[] | null, line: (levels: readonly Level[]) => string): string {
  return reached === null || reached.length === 0 ? first : `${first}\n${line(reached)}`
}
