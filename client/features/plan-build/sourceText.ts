import type { EntryFar } from '../../../shared/plan-build/entry-far.ts'
import { oneRFrom } from '../../../shared/plan-build/formulas.ts'
import type { FigureSource } from '../../../shared/plan-build/sources.ts'
import { formatScaled } from '../../../shared/price.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { LevelSource, PackLevelName } from '../../../shared/schemas/plan-sources.ts'
import type PlanBuildWordsOf from './locale/en.ts'

type PlanBuildWords = typeof PlanBuildWordsOf

/**
 * **The words beside a built plan's figures, and its «قواعد اجرا»** (PLAN-3, P2, D-838). Pure, so every label is a test.
 * Figures are Latin, at the instrument's own decimals (P1); a level is named as the morning card names it.
 */
export interface Namer {
  readonly words: PlanBuildWords
  /** Every level a plan may be built on: the morning card's six, and the prep indicator's opening range (PREP-1). */
  readonly zone: Readonly<Record<PackLevelName, string>>
}

const hundredths = (value: number): string => formatScaled(value, 100)

function levelName(source: LevelSource, namer: Namer): string {
  return source === 'PACK_BAR' ? namer.words.source.packBar : namer.zone[source]
}

export function sourceText(source: FigureSource, namer: Namer): string {
  const words = namer.words.source
  switch (source.from) {
    case 'LEVEL': return source.source === 'PACK_BAR' ? words.packBar : words.level(namer.zone[source.source])
    case 'STOP': return words.stop(hundredths(source.k_hundredths), source.family)
    case 'TARGET': {
      const target = source.target
      if (target.rule === 'NEXT_LEVEL') return words.nextLevel(namer.zone[target.source])
      return words.measuredMove(namer.zone[target.from], source.level === null ? '—' : levelName(source.level, namer))
    }
    case 'PANEL': return words.panel
    case 'RULE': return words.rule(namer.words.grade.reason[source.reason])
    case 'MANUAL': return words.manual
    case 'AUTO_1R': return words.auto1r
  }
}

/** «ورود دور از سطح پلن (1.40×ATR)». */
export const entryFarText = (far: EntryFar, words: PlanBuildWords): string => words.entryFar(hundredths(far.atr_multiple_hundredths))

/** `1170` → «19:30» — a minute of his day, as R7's hours are written. */
export const clockOfMinute = (minute: number): string => `${String(Math.trunc(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`

type RuleColumns = Pick<Card, 'direction' | 'entry_price_scaled' | 'stop_price_scaled' | 'invalidation_kind' | 'invalidation_level_scaled' | 'at_1r_action' | 'leg2_condition' | 'exit_by_minute'>

/**
 * **«قواعد اجرا», line by line** — what a built plan was written with, read-only (SIG-A evaluates them, D-838). The 1R
 * price is the card's own entry and stop now, so a stop he moved moves it; null lines are left out, and a plan with
 * no rule at all has none.
 */
export function rulesLines(card: RuleColumns, priceScale: number | null, words: PlanBuildWords): string[] {
  const price = (scaled: number): string => (priceScale === null ? '' : formatScaled(scaled, priceScale))
  const side = card.direction ?? 'LONG'
  const rules = words.rules
  const lines: string[] = []
  if (card.invalidation_kind !== null && card.invalidation_level_scaled !== null) lines.push(rules.invalidation[card.invalidation_kind][side](price(card.invalidation_level_scaled)))
  if (card.at_1r_action !== null && card.entry_price_scaled !== null && card.stop_price_scaled !== null) {
    lines.push(rules.at1r[card.at_1r_action](price(oneRFrom(card.entry_price_scaled, card.stop_price_scaled))))
  }
  if (card.leg2_condition !== null) lines.push(rules.leg2[card.leg2_condition])
  if (card.exit_by_minute !== null) lines.push(rules.exitBy(clockOfMinute(card.exit_by_minute)))
  return lines
}
