import type { Alignment } from '../day-context/alignment.ts'
import type { EntryType } from '../schemas/entry-type.ts'
import type { DerivedTarget, SetupFamily } from '../schemas/plan-sources.ts'
import type { EntryLevel, PackLevel } from './facts.ts'
import { beyond, bufferScaled, measuredMoveFrom, stopFrom } from './formulas.ts'

/**
 * **A #plan's entry, stop and target, derived from the bar pack by named formulas** (PLAN-3 item 2, D-836). Pure.
 *
 *   entry      the named level (a morning zone's, or the pack price a scenario's entry is on)
 *   structure  the losing-side edge: a tested level's extreme touch on that side; a day's or session's extreme itself
 *   stop       structure ∓ k × ATR(14, M5), k by setup type
 *   target     the nearest named level beyond the entry; none → a measured move 1× of the nearest level behind it;
 *              neither → no target, said
 *
 * There is no `entry ± n × (entry − stop)` anywhere: a target is structure, never arithmetic on the stop (D-835).
 * Every figure is a bar of the pack or one of the formulas in `formulas.ts`; where neither gives one, the field stays
 * empty with its reason — the owner's rule: a figure that is in no bar and comes from no named formula does not
 * enter the plan.
 */
type Side = 'LONG' | 'SHORT'

export type EntryGap = 'NOT_IN_PACK' | null
/** `AFTER_TRIGGER`: a prep level's plan, whose stop and target are set once the trigger has printed (PREP-1 R1). */
export type StopGap = 'NO_LEVEL' | 'NO_ATR' | 'NOT_POSITIVE' | 'AFTER_TRIGGER' | null
export type TargetGap = 'NO_LEVEL' | 'NO_NEXT_LEVEL' | 'AFTER_TRIGGER' | null

export interface Derivation {
  readonly level: Pick<EntryLevel, 'source' | 'scaled'> | null
  readonly structure_scaled: number | null
  readonly stop: { readonly k_hundredths: number; readonly scaled: number } | null
  readonly target: DerivedTarget | null
  readonly gaps: { readonly entry: EntryGap; readonly stop: StopGap; readonly target: TargetGap }
}

/** The stop's setup type (owner's ruling): an SP2L entry is SP2L's; otherwise the context — with it TREND, else BLSH. */
export function familyOf(entryType: EntryType | null, alignment: Alignment): SetupFamily {
  if (entryType === 'SP2L_E1' || entryType === 'SP2L_E2') return 'SP2L'
  return alignment === 'WITH' ? 'TREND' : 'BLSH'
}

/** The losing-side edge of the entry's level. Only a tested level's band is touches; an extreme's band is just its hour. */
export function structureOf(entry: EntryLevel, side: Side): number {
  const tested = entry.source === 'TESTED_HIGH' || entry.source === 'TESTED_LOW'
  if (!tested) return entry.scaled
  return side === 'LONG' ? Math.min(entry.scaled, entry.low) : Math.max(entry.scaled, entry.high)
}

/** The candidate nearest to `from` strictly on `side`'s side of it, or none. */
function nearest(candidates: readonly PackLevel[], from: number, side: Side): PackLevel | null {
  let found: PackLevel | null = null
  for (const candidate of candidates) {
    if (!beyond(candidate.level, from, side)) continue
    if (found === null || Math.abs(candidate.level - from) < Math.abs(found.level - from)) found = candidate
  }
  return found
}

export function targetOf(candidates: readonly PackLevel[], level: number, side: Side): DerivedTarget | null {
  const next = nearest(candidates, level, side)
  if (next !== null) return { rule: 'NEXT_LEVEL', source: next.source, scaled: next.level }
  const behind = nearest(candidates, level, side === 'LONG' ? 'SHORT' : 'LONG')
  if (behind === null) return null
  const scaled = measuredMoveFrom(level, behind.level)
  return scaled > 0 ? { rule: 'MEASURED_MOVE', from: behind.source, from_scaled: behind.level, scaled } : null
}

/** The facts a derivation reads — the figures of `PlanBuildFacts`, read-only. */
export interface DeriveInput {
  readonly entry: EntryLevel | null
  readonly atr_scaled: number | null
  readonly candidates: readonly PackLevel[]
  readonly refused_figure: string | null
}

export function derivePlan(facts: DeriveInput, choices: { readonly direction: Side; readonly kHundredths: number }): Derivation {
  const { entry, atr_scaled: atr } = facts
  const side = choices.direction
  const entryGap: EntryGap = entry === null && facts.refused_figure !== null ? 'NOT_IN_PACK' : null
  if (entry === null) return { level: null, structure_scaled: null, stop: null, target: null, gaps: { entry: entryGap, stop: 'NO_LEVEL', target: 'NO_LEVEL' } }

  const structure = structureOf(entry, side)
  const stopScaled = atr === null ? null : stopFrom(structure, bufferScaled(choices.kHundredths, atr), side)
  const stop = stopScaled !== null && stopScaled > 0 ? { k_hundredths: choices.kHundredths, scaled: stopScaled } : null
  const target = targetOf(facts.candidates, entry.scaled, side)
  return {
    level: { source: entry.source, scaled: entry.scaled },
    structure_scaled: structure,
    stop,
    target,
    gaps: { entry: null, stop: atr === null ? 'NO_ATR' : stop === null ? 'NOT_POSITIVE' : null, target: target === null ? 'NO_NEXT_LEVEL' : null },
  }
}

/**
 * **A prep level's plan** (PREP-1, the owner's ruling R1, D-941): the level is the entry and the structure its own price
 * (a day's extreme, `structureOf`); the stop and the target are not derived at all — at 09:30 there is no Signal candle
 * to stand behind, and no stop to take 2R from. Both wait for the trigger, said as such; their rules are the plan's text.
 * No arithmetic target is ever written (D-835 stands).
 */
export function deriveAfterTrigger(entry: EntryLevel, side: Side): Derivation {
  return {
    level: { source: entry.source, scaled: entry.scaled },
    structure_scaled: structureOf(entry, side),
    stop: null,
    target: null,
    gaps: { entry: null, stop: 'AFTER_TRIGGER', target: 'AFTER_TRIGGER' },
  }
}
