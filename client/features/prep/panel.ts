import type { PlanBuildFacts } from '../../../shared/plan-build/facts.ts'
import { approxFiguresAt, OPPOSITE_EDGE, prepPlaceOf } from '../../../shared/plan-build/prep-place.ts'
import type { PrepCardView } from '../../../shared/prep/view.ts'
import { formatScaled } from '../../../shared/price.ts'
import { moveText, ratioText } from '../../../shared/sp2l/context-text.ts'
import type { Words } from '../../app/locale/words.ts'
import type en from './locale/en.ts'

/**
 * **What sits under the prep card, as text** (PREP-1, D-940 … D-942). Pure, so every line is a test; the panel only
 * places them. Figures Latin, at the instrument's decimals (P1).
 */
type PrepWords = Words<typeof en>

/** SIG-A's row of record — or that it has none yet (it may land a minute after the indicator's file). */
export function recordLine(view: PrepCardView, words: PrepWords): string {
  const record = view.record
  if (record === null || record.ratio_bp === null || record.move_atr_hundredths === null) return words.noRecord
  return words.record(words.labels[record.label], ratioText(record.ratio_bp), moveText(record.move_atr_hundredths))
}

/** The warning, when the two readings of the same bars differ (spec §7.2); nothing otherwise. */
export function crossLine(view: PrepCardView, words: PrepWords): string | null {
  if (view.cross.state !== 'differ') return null
  return view.cross.delta_bp > 0 ? `${words.differ} ${words.differBy(formatScaled(view.cross.delta_bp, 10_000))}` : words.differ
}

/** Whose trend the four buttons follow (R2) — his call, SIG-A's row, or the indicator's own label. */
export const sideLine = (view: PrepCardView, words: PrepWords): string => words.side(words.labels[view.trend.trend], words.from[view.trend.from])

/** «10:02» — his clock, from the instant the server stamped with his offset. */
export const clockOf = (instant: string): string => instant.slice(11, 16)

/**
 * **A prep level's plan text** (R1; UX-8 A1, D-977): the entry, stop and target are set once the trigger has printed, so
 * the boxes stay empty and the TEXT carries their approximate figures — the arithmetic he did by hand on 2026-11-09:
 * `ورود ≈ <level>` · `استاپ ≈ <level ∓ 1.0×ATR5>` (PLAY-1 adds the rule the real stop follows, since no Signal bar
 * exists yet) · `تارگت ≈ ورود ± 2R → <figure>` · `ساختاری: <MM | the pair's opposite edge>`. On a trend day a level
 * behind the 09:30 close says what a return to it means (A4). Scaled integers; Latin figures at the symbol's digits (P1).
 */
export function planBodyOf(facts: PlanBuildFacts, words: PrepWords): string {
  const prep = facts.after_trigger
  if (prep === null || facts.entry === null) return ''
  const price = (scaled: number): string => formatScaled(scaled, facts.price_scale)
  const side = facts.direction ?? 'LONG'
  const level = facts.entry.scaled
  const { stop, target } = approxFiguresAt(level, prep.atr5_scaled, side)
  const [away, toward] = side === 'LONG' ? ['−', '+'] : ['+', '−']
  const opposite = prep.levels.find(({ kind: edge }) => edge === OPPOSITE_EDGE[prep.kind]) // a level's kind, not a card's
  const structural = prep.play === 'PLAY_1'
    ? (prep.structural_scaled === null ? null : words.plan.structuralMM(price(prep.structural_scaled)))
    : (opposite === undefined ? null : words.plan.structuralEdge(price(opposite.scaled), opposite.kind))
  const behind = prep.play === 'PLAY_1' && prep.close_scaled !== null && prepPlaceOf(level, prep.levels, prep.close_scaled, side) === 'BEHIND'
  return [
    words.plan.level(prep.kind, price(level), String(prep.touches_48h)),
    words.plan.entry(price(level), words.plan.how[prep.play]),
    prep.play === 'PLAY_1'
      ? words.plan.stopTrend(price(stop), away, price(prep.atr5_scaled), price(prep.atr1_scaled))
      : words.plan.stopRange(price(stop), away, price(prep.atr5_scaled)),
    words.plan.target(toward, price(target)),
    ...(structural === null ? [] : [structural]),
    ...(behind ? [words.plan.behind[side]] : []),
  ].join('\n')
}
