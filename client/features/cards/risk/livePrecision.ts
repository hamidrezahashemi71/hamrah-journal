import type { Words } from '../../../app/locale/words.ts'
import { refusalOf } from './format.ts'
import type riskEn from './locale/en.ts'

/**
 * **What a price box says as he types or pastes** (FAST-PLAN-1, D-1212) — the save's own refusal, in its own words, for the one
 * problem no further key can mend: a digit that is not zero beyond the symbol's decimals (6942.65 where the symbol has one).
 *
 * Every other unreadable text — empty, «44o8», a lone «.» — may still be someone typing, so it stays the save's to say
 * (`positionErrors`) and nothing flickers under the box. Trailing zeros are no problem at all: 6942.60 is 6942.6 (`readDecimal`).
 * With no symbol there is no scale and nothing to say (D-305).
 */
export function tooPreciseSaid(text: string, priceScale: number | null, refuse: Pick<Words<typeof riskEn>['refuse'], 'price'>): string | undefined {
  if (priceScale === null || refusalOf(text, priceScale)?.problem !== 'tooPrecise') return undefined
  return refuse.price(text, priceScale) ?? undefined
}
