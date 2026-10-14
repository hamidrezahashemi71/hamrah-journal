import { CARD_KINDS } from './index.ts'
import type { CardKindId } from './types.ts'

/** Whether a card of this kind has a «هشدار قیمت» button (5L-D part B) — read off the registry, so the list names no kind. */
export function offersPriceAlert(kind: CardKindId): boolean {
  return CARD_KINDS[kind].priceAlert === 'offered'
}
