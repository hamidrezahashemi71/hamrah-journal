import { brokerDayOfUnix } from '../../../shared/broker-day.ts'
import { SIGNAL1_PYRAMID, type Signal1Pyramid } from '../../../shared/edge-health/params.ts'
import { walkFrom, type HitWalk, type Walk, type WalkLevels } from '../../../shared/edge-health/walk.ts'
import type { OhlcBar } from '../../../shared/sp2l/bars.ts'

/**
 * **A labelled sensitivity, NOT a rule: "market at the next close"** (SIG-C-SHADOW, the owner's plan-mode ruling Q3 of
 * 2026-11-10, D-953). No 2026-10-21 ruling with a market fallback was found in any file; neither the journal nor the Python
 * reference has one. This is the session's reading of the brief's words, for the report only — nothing stores it, nothing
 * in the journal runs it.
 *
 * If the E1 limit is touched on the first bar after the key bar (row i+2), it fills there as the system's limit does.
 * Otherwise, unless that bar closes beyond the stop or on another day, leg 1 enters at that bar's close C and the same rule
 * is walked from C: R = |C − SL|, TP = C ± 2R, the add at C ± 1R, leg 1 to C — from the bar AFTER (no look inside the bar it
 * entered at the close of). The lots stay those sized at the signal on |E1 − SL|, as an alert would have sized them.
 */
export const marketAtNextClose: HitWalk = (bars: readonly OhlcBar[], signalIndex: number, levels: WalkLevels, mayAdd: boolean, rules: Signal1Pyramid = SIGNAL1_PYRAMID): Walk => {
  const signal = bars[signalIndex]
  const next = bars[signalIndex + 2]
  if (signal === undefined) return { state: 'unfilled' }
  if (next === undefined) return { state: 'unfinished' }
  if (brokerDayOfUnix(next.time) !== brokerDayOfUnix(signal.time)) return { state: 'unfilled' }
  const long = levels.side === 'LONG'
  if (long ? next.low <= levels.e1_scaled : next.high >= levels.e1_scaled) return walkFrom(bars, signalIndex + 2, signalIndex + 2, levels, mayAdd, rules)
  const risk = long ? next.close - levels.sl_scaled : levels.sl_scaled - next.close
  if (risk <= 0) return { state: 'unfilled' }
  const target = long ? next.close + rules.rewardR * risk : next.close - rules.rewardR * risk
  return walkFrom(bars, signalIndex + 2, signalIndex + 3, { side: levels.side, e1_scaled: next.close, sl_scaled: levels.sl_scaled, tp_scaled: target }, mayAdd, rules)
}
