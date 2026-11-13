import { VALUE_LABELS } from '../../../../shared/card-revisions/labels.ts'
import type { Card } from '../../../../shared/schemas/card.ts'

/**
 * **How the order that opened a `#trade` was placed, as the card says it** (GREEN-4, 0069, D-983): `Stop`, `Market`,
 * `Limit` — MetaTrader's own word, from the one table the card's history reads too (`labels.ts`), so the line and the
 * history cannot name it differently. **Null when it was not read** (his brief: "a trade with no known order type
 * shows nothing") — a trade he typed, an order the terminal did not return, a stop-limit.
 */
export function orderTypeText(card: Pick<Card, 'order_type'>, language: 'fa' | 'en'): string | null {
  if (card.order_type === null) return null
  return VALUE_LABELS.order_type?.[card.order_type]?.[language] ?? card.order_type
}
