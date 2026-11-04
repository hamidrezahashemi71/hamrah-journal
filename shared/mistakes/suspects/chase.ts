import { entryFarOf } from '../../plan-build/entry-far.ts'
import type { PlanSources } from '../../schemas/plan-sources.ts'
import type { Direction } from '../../schemas/primitives.ts'

/**
 * **CHASE — a fill beyond its plan's level, on the late side, by more than K × ATR** (SMB7-A, D-927; Holden's mistake
 * #3, tagged CHASED). PLAN-3's own figures and its one arithmetic (`entryFarOf`, D-838): the level the plan was built
 * on, that derivation's ATR, and K as Settings stand — STATS-1B's `entry_far` judges the same fill the same way
 * (D-905). Then the owner's plan-mode ruling R5: only a buy filled ABOVE the level, or a sell BELOW it, was chased; a
 * fill at a better price than the level is never called one.
 *
 * Null — nothing suggested — whenever it cannot be judged: a plan typed by hand (no derivation), no level or ATR in it,
 * a derivation of another side or symbol than the trade (no longer the plan he took, D-838), or no fill. A trade with
 * no plan is never judged here (R2: BRK-1's level for it is a swing within ¼ ATR of the entry by construction).
 */
export interface ChaseEvidence {
  readonly rule: 'CHASE'
  /** How far from the level, in hundredths of the plan's ATR, floored — «1.40×ATR». */
  readonly atr_multiple_hundredths: number
  /** The K it was judged against, as Settings stand. */
  readonly k_hundredths: number
}

export interface ChaseTrade {
  readonly direction: Direction | null
  readonly symbol: string | null
  /** The fill — the trade's entry (`card-kinds/trade.ts`). */
  readonly entry_price_scaled: number | null
}

export function chaseOf(trade: ChaseTrade, sources: PlanSources | null, kHundredths: number): ChaseEvidence | null {
  const { direction, entry_price_scaled: entry } = trade
  if (direction === null || entry === null || sources === null || sources.level === null) return null
  if (sources.symbol !== trade.symbol || sources.direction !== direction) return null
  const far = entryFarOf(entry, sources, kHundredths)
  if (far === null) return null
  const late = direction === 'LONG' ? entry > sources.level.scaled : entry < sources.level.scaled
  return late ? { rule: 'CHASE', atr_multiple_hundredths: far.atr_multiple_hundredths, k_hundredths: kHundredths } : null
}
