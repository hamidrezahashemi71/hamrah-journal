import { kindFilledFrom } from '../card-kinds/index.ts'
import { cardsOfKind } from '../card-kinds/link.ts'
import type { Card } from '../schemas/card.ts'

/**
 * **The `#balance` cards before an account's first trade, and what an edit of its initial balance does to them**
 * (owner's ruling on D-357 (1), day 23B-5; D-361). Pure.
 *
 * The exact-sum rule (D-339) calls the deposits and withdrawals before the first trade the initial balance **only when
 * they add up to it exactly**. When they do not, the sync offers them unticked, and he may write them as `#balance`
 * cards. If he then edits the initial balance so that they DO add up, the same money is in the balance twice — once in
 * the initial balance, once in the cards — and nothing on screen would say so. So the edit is stopped with a warning
 * naming those cards and their sum beside the new figure, before it is saved.
 *
 * "Before the first trade" here is the journal's: the cards he holds, by instant. Kinds come from the registry — the
 * kind a balance row is filled into, the kind an opening deal is — so no kind is named.
 */
export function openingBalanceCards(cards: readonly Card[]): Card[] {
  const balanceKind = kindFilledFrom('DEAL', 'balance')
  const tradeKind = kindFilledFrom('DEAL', 'opening')
  if (balanceKind === null || tradeKind === null) return []
  const live = cards.filter((card) => card.deleted_at === null)
  const firstTrade = Math.min(...cardsOfKind(live, tradeKind.id).map((card) => Date.parse(card.occurred_at)))
  return cardsOfKind(live, balanceKind.id)
    .filter((card) => Date.parse(card.occurred_at) < firstTrade)
    .sort((a, b) => Date.parse(a.occurred_at) - Date.parse(b.occurred_at) || a.id.localeCompare(b.id))
}

export interface OpeningBalanceWarning {
  readonly cards: readonly Card[]
  /** What those cards add up to, signed (a withdrawal counts with its sign, as in D-339). */
  readonly sum_minor: number
  readonly new_initial_minor: number
  /** The sum is exactly the new initial balance: the exact-sum rule would now call that money the initial balance too. */
  readonly counted_twice: boolean
}

/** Null when there is nothing to say: the initial balance is unchanged, or no `#balance` card precedes the first trade. */
export function openingBalanceWarning(
  openingCards: readonly Card[],
  oldInitialMinor: number,
  newInitialMinor: number,
): OpeningBalanceWarning | null {
  if (newInitialMinor === oldInitialMinor || openingCards.length === 0) return null
  const amounts = openingCards.flatMap((card) => (card.amount_minor === null ? [] : [card.amount_minor]))
  const sum_minor = amounts.reduce((total, amount) => total + amount, 0)
  return { cards: openingCards, sum_minor, new_initial_minor: newInitialMinor, counted_twice: sum_minor === newInitialMinor }
}
