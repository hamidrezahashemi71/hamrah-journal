import type { SurviveFact } from '../../../shared/schemas/day-review.ts'
import { tradeStamps } from '../../../shared/trade-stamps/stamps.ts'
import { isTrade, type DayReviewInput } from './input.ts'

/**
 * **«فردا» at the day's entries, and «قوانین»** (SURVIVE-1, D-780) — v11's `survive`. Pure. Counted from the same stamps
 * the cards show, so a card's «فردا: در خطر» and the review's count cannot disagree; a trade with no frozen state is
 * `unrecorded`, never `yes` — a count never comes from an absence.
 */
export function surviveFact(input: DayReviewInput): SurviveFact {
  const all = tradeStamps(input.stamps)
  const states = input.cards.filter(isTrade).map((card) => all.get(card.id)?.alive_tomorrow ?? null)
  const count = (state: string): number => states.filter((one) => one === state).length
  return {
    entries: {
      n: states.length, yes_n: count('yes'), at_risk_n: count('at_risk'), no_n: count('no'), unknown_n: count('unknown'),
      unrecorded_n: states.filter((one) => one === null).length,
    },
    rule_findings: input.ruleFindings === undefined ? null : [...input.ruleFindings],
  }
}
