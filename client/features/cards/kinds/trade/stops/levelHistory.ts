import { stepR, stepTone, type StepTone } from '../../../../../../shared/level-moves/tone.ts'
import type { LevelStep } from '../../../../../../shared/level-moves/timeline.ts'
import type { LevelKind } from '../../../../../../shared/schemas/level-move.ts'
import { formatScaled } from '../../../../../../shared/price.ts'
import { signedR } from '../outcome/excursionText.ts'

/**
 * **What each step of a stop or target history says** (STOP-HIST-1, D-571). Pure, so its words are tested here and the
 * component only lays them out.
 *
 * - The price, Latin, at the instrument's scale; «حذف شد» when the line removed it.
 * - The broker's clock to the minute — `12:31` — or «ثبت نشده» for the step only the pair at close knows of.
 * - The tag, by `stepTone` (FIELD-1G, D-621 — the position feed reads the same rule): a step away from the entry
 *   «گشاد شد −0.20R», in the muted red; a stop past the entry «قفل +0.37R», in the green; a stop moved toward the entry
 *   and still losing «کمتر شد −0.38R»; any other its level in R, `+2.10R`. The initial step carries none.
 */
export interface HistoryWords {
  readonly removed: string
  readonly notRecorded: string
  readonly widened: string
  readonly locked: string
  readonly reduced: string
}

export interface HistoryItem {
  readonly price: string
  /** `12:31`, the gap's words, or null for the initial value. */
  readonly time: string | null
  /** A word, when the step has one, and the R beside it — kept apart so the R sits in its own left-to-right run. */
  readonly tag: StepTag | null
  readonly gap: boolean
}

export interface StepTag {
  readonly label: string | null
  readonly r: string
  readonly tone: StepTone
}

export function historyItems(steps: readonly LevelStep[], level: LevelKind, priceScale: number, words: HistoryWords): HistoryItem[] {
  return steps.map((step, index) => ({
    price: step.price_scaled === null ? words.removed : formatScaled(step.price_scaled, priceScale),
    time: step.gap ? words.notRecorded : step.broker_time === null ? null : step.broker_time.slice(11, 16),
    tag: toneTag(...toneOf(step, steps[index - 1], level), words),
    gap: step.gap,
  }))
}

const toneOf = (step: LevelStep, before: LevelStep | undefined, level: LevelKind): [StepTone | null, number | null] => {
  const tone = stepTone(step, before, level)
  return [tone, stepR(step, tone)]
}

/** A step's word and R by its tone — `plain` says no word. Null with no tone. Read by the position feed too. */
export function toneTag(tone: StepTone | null, r: number | null, words: HistoryWords): StepTag | null {
  if (tone === null || r === null) return null
  const label = { widened: words.widened, locked: words.locked, reduced: words.reduced, plain: null }[tone]
  return { label, r: signedR(r), tone }
}
