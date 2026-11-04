import { levelTimeline, type TimelineMove, type TimelineTrade } from '../../level-moves/timeline.ts'
import { stepTone } from '../../level-moves/tone.ts'

/**
 * **STOP_WIDENED — a stop moved to the worse side** (SMB7-A, D-927; mistake #6's held loser, tagged MOVED_STOP by the
 * owner's ruling R1). Exactly the red «گشاد شد» rows the card draws under its stop (STOP-HIST-1, D-571): the same
 * `levelTimeline` over the position's SL moves and the pair at close, and the same `stepTone` — so the suggestion never
 * names a widening the card does not show. TP moves are never read.
 *
 * Null with no instrument scale, or no stop when set — no R basis, so no tone, so no red row — or no step widened.
 */
export interface StopWidenedEvidence {
  readonly rule: 'STOP_WIDENED'
  /** How many of the steps read «گشاد شد». */
  readonly widened_steps: number
}

export function stopWidenedOf(trade: TimelineTrade, priceScale: number | null, moves: readonly TimelineMove[]): StopWidenedEvidence | null {
  if (priceScale === null) return null
  const steps = levelTimeline({ trade, priceScale, moves, level: 'SL' })
  const widened = steps.filter((step, index) => stepTone(step, steps[index - 1], 'SL') === 'widened').length
  return widened === 0 ? null : { rule: 'STOP_WIDENED', widened_steps: widened }
}
