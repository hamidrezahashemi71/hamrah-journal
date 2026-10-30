import type { PlanSources } from '../schemas/plan-sources.ts'

/**
 * **«ورود دور از سطح پلن»** (PLAN-3 item 4, P3, D-838) — an entry farther than K × ATR from the level the plan was
 * built on. Pure, integers: `distance × 100 > K × ATR`, never a division before the comparison.
 *
 * A warning beside the plan's gate rows, never one of them and never a block (the executor's gates are untouched).
 * Null when it is not far, or cannot be judged: a plan typed by hand, a scenario price the pack did not hold, no ATR.
 */
export interface EntryFar {
  /** The distance in hundredths of ATR, floored — «1.40×ATR». */
  readonly atr_multiple_hundredths: number
}

export function entryFarOf(entryScaled: number | null, sources: PlanSources | null, kHundredths: number): EntryFar | null {
  if (entryScaled === null || sources === null || sources.level === null || sources.atr_scaled === null) return null
  const distance = Math.abs(entryScaled - sources.level.scaled)
  if (distance * 100 <= kHundredths * sources.atr_scaled) return null
  return { atr_multiple_hundredths: Math.floor((distance * 100) / sources.atr_scaled) }
}
