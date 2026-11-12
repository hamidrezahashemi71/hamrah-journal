import type { RuleGrade } from '../schemas/grade.ts'
import type { Direction } from '../schemas/primitives.ts'
import type { TradablePrepKind } from '../schemas/prep.ts'
import type { PlanBuildFacts } from './facts.ts'

/**
 * **Where a prep level stands for a plan on it** (UX-8 A1, A4; the owner's ruling of 2026-11-12; D-977, D-979). Pure, in
 * scaled integers, from the indicator's run as the journal keeps it — the four tradable levels, the 09:30 close, ATR5,
 * and the measured move. Nothing here reads a clock or a quote: a grade is reproducible from the run alone.
 *
 *   place      `AHEAD_NEAREST` — the first tradable level beyond the close in the plan's direction (UP: the lowest
 *              above it); `AHEAD_FURTHER` — a later one; `BEHIND` — at or behind the close: price must come back
 *              to it, and on a trend day that voids the structure (PLAY-2's ground)
 *   room       the measured move beyond the level in the plan's direction, closer than R≈ = 1.0×ATR5 — the approximate
 *              stop A1 writes — so the structural target is under 1R away
 */
export type PrepPlace = 'AHEAD_NEAREST' | 'AHEAD_FURTHER' | 'BEHIND'

const ahead = (price: number, close: number, side: Direction): boolean => (side === 'LONG' ? price > close : price < close)

export function prepPlaceOf(level: number, levels: readonly { readonly scaled: number }[], close: number, side: Direction): PrepPlace {
  if (!ahead(level, close, side)) return 'BEHIND'
  const distance = (price: number): number => Math.abs(price - close)
  const nearest = Math.min(...levels.map((one) => one.scaled).filter((price) => ahead(price, close, side)).map(distance))
  return distance(level) <= nearest ? 'AHEAD_NEAREST' : 'AHEAD_FURTHER'
}

/** The measured move lies beyond the level in the plan's direction, less than one R≈ (1.0×ATR5) away. */
export function noRoomToMeasuredMove(level: number, measuredMove: number | null, atr5: number, side: Direction): boolean {
  if (measuredMove === null || !ahead(measuredMove, level, side)) return false
  return Math.abs(measuredMove - level) < atr5
}

/** A range day's structural target for a level: the other edge of its own pair — PDH ↔ PDL, OR-H ↔ OR-L. */
export const OPPOSITE_EDGE: Readonly<Record<TradablePrepKind, TradablePrepKind>> = { PDH: 'PDL', PDL: 'PDH', 'OR-H': 'OR-L', 'OR-L': 'OR-H' }

/**
 * **A prep level's grade by its place** (UX-8 A4, the owner's ruling of 2026-11-12): only a news-free plan with his
 * trend call (`WITH`) and a run that says its 09:30 close is refined — everything else keeps the rule's grade (news C,
 * RANGE B, AGAINST C, no call none, a file from before the close: as before).
 *
 *   the measured move ahead of it and under R≈ = 1.0×ATR5 away   → C  NO_ROOM
 *   the first tradable level beyond the close                    → A  AHEAD_NEAREST
 *   a later level ahead                                          → B  AHEAD_FURTHER
 *   at or behind the close                                       → B  BEHIND (the text says a return there voids the trend)
 *
 * The size follows the letter through D-837's rows: B weighs as a range, a C not the rule's own row as «خلاف».
 */
export function prepGradeOf(base: RuleGrade, facts: PlanBuildFacts, side: Direction): RuleGrade {
  const prep = facts.after_trigger
  if (base.reason !== 'WITH' || prep === null || prep.close_scaled === null || facts.entry === null) return base
  const level = facts.entry.scaled
  if (noRoomToMeasuredMove(level, prep.structural_scaled, prep.atr5_scaled, side)) return { rule: 'C', reason: 'NO_ROOM' }
  const place = prepPlaceOf(level, prep.levels, prep.close_scaled, side)
  return place === 'AHEAD_NEAREST' ? { rule: 'A', reason: place } : { rule: 'B', reason: place }
}

/** The approximate stop and target A1 writes: the level ∓ 1.0×ATR5, and the level ± 2R. Integers in, integers out. */
export function approxFiguresAt(level: number, atr5: number, side: Direction): { readonly stop: number; readonly target: number } {
  return side === 'LONG' ? { stop: level - atr5, target: level + 2 * atr5 } : { stop: level + atr5, target: level - 2 * atr5 }
}
