import type { PlanSources } from '../schemas/plan-sources.ts'

/**
 * **«ورود دور از سطح پلن»** (PLAN-3 item 4, P3, D-838) — an entry farther than K × ATR from the level the plan was
 * built on. Pure, integers: `distance × 100 > K × ATR`, never a division before the comparison.
 *
 * A warning beside the plan's gate rows, never one of them and never a block (the executor's gates are untouched).
 * Null when it is not far, or cannot be judged: a plan typed by hand, a scenario price the pack did not hold, no ATR.
 * STATS-1B judges a trade's fill by the same two functions against its plan's derivation (`entry_far`, D-905).
 */
export interface EntryFar {
  /** The distance in hundredths of ATR, floored — «1.40×ATR». */
  readonly atr_multiple_hundredths: number
}

/** The distance from the built level and the ATR it is measured in, or null when either is not there. */
function judged(entryScaled: number | null, sources: PlanSources | null): { distance: number; atr: number } | null {
  if (entryScaled === null || sources === null || sources.level === null || sources.atr_scaled === null) return null
  return { distance: Math.abs(entryScaled - sources.level.scaled), atr: sources.atr_scaled }
}

/** **How far `entryScaled` is from the plan's built level, in hundredths of its ATR, floored**; null when not judgeable. */
export function entryDistanceOf(entryScaled: number | null, sources: PlanSources | null): number | null {
  const at = judged(entryScaled, sources)
  return at === null ? null : Math.floor((at.distance * 100) / at.atr)
}

export function entryFarOf(entryScaled: number | null, sources: PlanSources | null, kHundredths: number): EntryFar | null {
  const at = judged(entryScaled, sources)
  if (at === null || at.distance * 100 <= kHundredths * at.atr) return null
  return { atr_multiple_hundredths: Math.floor((at.distance * 100) / at.atr) }
}
