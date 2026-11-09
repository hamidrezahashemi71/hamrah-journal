import type { PlanBuildFacts } from '../../../shared/plan-build/facts.ts'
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

/** The day fact «پرپ انجام شد», or what is missing for it. Never a gate. */
export function factLine(view: PrepCardView, words: PrepWords): string {
  const fact = view.fact
  return fact.done ? words.done : words.notDone(fact.missing.map((one) => words.missing[one]).join('، '))
}

/** «10:02» — his clock, from the instant the server stamped with his offset. */
export const clockOf = (instant: string): string => instant.slice(11, 16)

/**
 * **A prep level's plan text** (R1): the level, then its play's rules — the entry, the stop and the target are set once
 * the trigger has printed, so they are words here, never a figure in a box; on a trend day, the measured move beside.
 */
export function planBodyOf(facts: PlanBuildFacts, words: PrepWords): string {
  const prep = facts.after_trigger
  if (prep === null || facts.entry === null) return ''
  const price = (scaled: number): string => formatScaled(scaled, facts.price_scale)
  const play = words.plan[prep.play]
  return [
    words.plan.level(prep.kind, price(facts.entry.scaled), String(prep.touches_48h)),
    play.entry,
    prep.play === 'PLAY_1' ? words.plan.PLAY_1.stop(price(prep.atr1_scaled)) : words.plan.PLAY_2.stop(price(prep.atr5_scaled)),
    play.target,
    ...(prep.structural_scaled === null ? [] : [words.plan.structural(price(prep.structural_scaled))]),
  ].join('\n')
}
