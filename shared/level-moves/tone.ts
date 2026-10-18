import type { LevelKind } from '../schemas/level-move.ts'
import type { LevelStep } from './timeline.ts'

/**
 * **What one step of a stop or target says, as a tone** (STOP-HIST-1 D-571, FIELD-1G D-621). One rule, read by the
 * #trade card's history line and by the position feed box alike, so the two can never colour a move differently.
 *
 * - `widened` — away from the entry: a stop further into his loss, a target pushed further out. The muted red.
 * - `locked` — a stop past the entry, in his favour. The green.
 * - `reduced` — a stop moved toward the entry and still on the losing side: «کمتر شد». Neutral.
 * - `plain` — any other step with an R: a target pulled in, a stop exactly at the entry.
 *
 * Null for the initial value, for a removal and for a step with no R to measure (no initial stop, no entry).
 * `before` is the step before it: a stop put back after a removal moved from nothing, so it is never «کمتر شد».
 */
export type StepTone = 'widened' | 'locked' | 'reduced' | 'plain'

export function stepTone(step: LevelStep, before: LevelStep | undefined, level: LevelKind): StepTone | null {
  if (step.initial) return null
  if (step.widened && step.widened_by_r_hundredths !== null) return 'widened'
  if (step.r_hundredths === null) return null
  if (level === 'SL' && step.r_hundredths > 0) return 'locked'
  // Not away, and a real change (`levelTimeline` drops a step equal to the one before): toward the entry — from a level.
  if (level === 'SL' && step.r_hundredths < 0 && before !== undefined && before.price_scaled !== null) return 'reduced'
  return 'plain'
}

/** The R a step prints beside its tone: how far a widening moved, otherwise the level itself. Null with no tone. */
export function stepR(step: LevelStep, tone: StepTone | null): number | null {
  if (tone === null) return null
  return tone === 'widened' ? step.widened_by_r_hundredths : step.r_hundredths
}
