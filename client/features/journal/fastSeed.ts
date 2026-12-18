import type { Card } from '../../../shared/schemas/card.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import { soleSymbol } from '../cards/index.ts'

/**
 * **The symbol «پلن سریع» opens on** (FAST-PLAN-1, D-1213; his brief: "the last used one chosen") — pure: the one the day's newest
 * card names, among the symbols this account defines; else the account's only one. Two or more and no card that names one:
 * none, for the journal never chooses a symbol — a price's multiplier — for him (D-273, D-305).
 */
export function symbolToOpen(cards: readonly Pick<Card, 'symbol' | 'created_at'>[], instruments: readonly Instrument[]): string | null {
  const named = cards.filter((card) => instruments.some((one) => one.symbol === card.symbol))
  const newest = named.reduce<(typeof named)[number] | null>((last, card) => (last === null || Date.parse(card.created_at) > Date.parse(last.created_at) ? card : last), null)
  return newest?.symbol ?? soleSymbol(instruments)
}
