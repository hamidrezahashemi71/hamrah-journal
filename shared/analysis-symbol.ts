import { planOfferOf } from './plan-build/offer.ts'
import { SymbolSchema } from './schemas/primitives.ts'

/**
 * **The symbol an #analysis reads, filled — never asked** (BRK-1, the owner's plan-mode ruling of 2026-11-01, D-871).
 * Pure, and the one rule: the #analysis form prefills by it, the AI save and the morning card write by it, and 0054's
 * backfill reads Claude's answers by its first half.
 *
 * 1. Claude's answer names it — its scenario's symbol, or the morning card's (`planOfferOf`, the one parser);
 * 2. else the account's day holds exactly one symbol among its #plan and #trade cards;
 * 3. else NULL — which counts as "the same" when a new #plan looks for the analysis it came from.
 *
 * A name only as the journal writes a symbol (`SymbolSchema`): a lowercase or suffixed one is not corrected into one.
 */
export function answerSymbolOf(answer: string, question: string | null): string | null {
  const symbol = planOfferOf(answer, question)?.symbol ?? null
  return symbol !== null && SymbolSchema.safeParse(symbol).success ? symbol : null
}

export function analysisSymbolOf(answerSymbol: string | null, daySymbols: readonly (string | null)[]): string | null {
  if (answerSymbol !== null) return answerSymbol
  const named = new Set(daySymbols.filter((symbol): symbol is string => symbol !== null))
  return named.size === 1 ? ([...named][0] ?? null) : null
}
