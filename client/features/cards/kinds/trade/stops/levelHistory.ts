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
 * - The tag: a step away from the entry «گشاد شد −0.20R», in the muted red; a stop past the entry «قفل +0.37R»; any
 *   other its level in R, `−0.50R` or `+2.10R`. The initial step carries none — it is −1R by definition for a stop.
 */
export interface HistoryWords {
  readonly removed: string
  readonly notRecorded: string
  readonly widened: string
  readonly locked: string
}

export interface HistoryItem {
  readonly price: string
  /** `12:31`, the gap's words, or null for the initial value. */
  readonly time: string | null
  /** A word, when the step has one, and the R beside it — kept apart so the R sits in its own left-to-right run. */
  readonly tag: { readonly label: string | null; readonly r: string; readonly tone: 'widened' | 'plain' } | null
  readonly gap: boolean
}

export function historyItems(steps: readonly LevelStep[], level: LevelKind, priceScale: number, words: HistoryWords): HistoryItem[] {
  return steps.map((step) => ({
    price: step.price_scaled === null ? words.removed : formatScaled(step.price_scaled, priceScale),
    time: step.gap ? words.notRecorded : step.broker_time === null ? null : step.broker_time.slice(11, 16),
    tag: step.initial ? null : tagOf(step, level, words),
    gap: step.gap,
  }))
}

function tagOf(step: LevelStep, level: LevelKind, words: HistoryWords): HistoryItem['tag'] {
  if (step.widened && step.widened_by_r_hundredths !== null) return { label: words.widened, r: signedR(step.widened_by_r_hundredths), tone: 'widened' }
  if (step.r_hundredths === null) return null
  return { label: level === 'SL' && step.r_hundredths > 0 ? words.locked : null, r: signedR(step.r_hundredths), tone: 'plain' }
}
