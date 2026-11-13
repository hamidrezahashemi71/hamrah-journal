import type { RollingPoint } from '../../../shared/schemas/stats-expectancy.ts'
import { amountOf } from './arithmetic.ts'
import type { ClosedTrade } from './cells.ts'

/**
 * **Rolling expectancy** (STATS-1C A3, D-986): for the k-th closed trade in close order, from k = `window` on, the mean
 * of the `window` trades ending at it — money over all of them, R over those of them that have one (its `r_n` carried,
 * so an unknown R is never a 0 in the mean). No point before the window is full.
 */
export function rollingOf(ordered: readonly ClosedTrade[], window: number): RollingPoint[] {
  return ordered.flatMap((trade, index) => {
    const mean = index + 1 < window ? null : amountOf(ordered.slice(index + 1 - window, index + 1).map((one) => one.figure)).per_trade
    return mean === null ? [] : [{ k: index + 1, day: trade.closed_day ?? trade.journal_day, mean }]
  })
}
