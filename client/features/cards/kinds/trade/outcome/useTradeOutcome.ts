import { planOutcomeOf, type PlanOutcome } from '../../../../../../shared/plan-outcome.ts'
import type { Card } from '../../../../../../shared/schemas/card.ts'
import { useBalanceVeil } from '../../../../day-rules/index.ts'
import { useSettlingCards } from '../../../settlements/settlements.ts'

/** A #trade's reading: what became of it, its settling cards, and whether its money is veiled. */
export interface TradeOutcome {
  /** `planOutcomeOf`'s — closed only when closed WHOLE, with the whole net (the balance terms). */
  readonly outcome: PlanOutcome
  readonly settling: readonly Card[]
  /** The trade's money is the day of its last close's (G8, D-667): «••••» on the line and the compact figure, no ground. */
  readonly veiled: boolean
}

/** The latest day among the trade's own and its closes' — the day whose balance veil hides its net (`OutcomeLine`'s rule). */
export const lastCloseDay = (card: Pick<Card, 'day'>, settling: readonly Pick<Card, 'day'>[]): string =>
  settling.reduce((latest, one) => (one.day > latest ? one.day : latest), card.day)

/**
 * **One reading for the trade** (UX-13 item 2, data-integrity-reviewer's MAJOR 3 on the plan; D-1151): the outcome line,
 * the ground and the compact row's «خالص» figure all read this answer, so the line, the tint and the figure can never
 * disagree — one settling read, one "closed whole", one veil day.
 */
export function useTradeOutcome(card: Card): TradeOutcome {
  const settling = useSettlingCards(card.id)
  const veil = useBalanceVeil(card.account_id)
  return { outcome: planOutcomeOf(card, settling), settling, veiled: veil.veiled(lastCloseDay(card, settling)) }
}
