import { MISTAKES, type MistakeId } from '../../../shared/mistakes/index.ts'
import type { Card } from '../../../shared/schemas/card.ts'

/**
 * **The day's trades that carry one of Holden's seven** (SMB7-A, D-928) — what the mistakes box lists, in the day's own
 * order. The registry's `core` says which tags those are, so no tag is named here; and only a #trade can hold a tag at
 * all (`mistakes_only_on_a_trade`, 0023), so no kind is named either. A card with none is not a row, and a day
 * with none draws no box.
 */
export interface DayMistake {
  readonly card_id: string
  readonly occurred_at: string
  readonly direction: Card['direction']
  readonly symbol: string | null
  readonly tags: readonly MistakeId[]
}

const CORE: readonly MistakeId[] = MISTAKES.filter((mistake) => mistake.core).map((mistake) => mistake.id)

export function dayMistakesOf(cards: readonly (Pick<Card, 'id' | 'occurred_at' | 'direction' | 'symbol'> & { readonly mistake_tags: readonly string[] | null })[]): DayMistake[] {
  return cards.flatMap((card) => {
    const tags = CORE.filter((id) => (card.mistake_tags ?? []).includes(id))
    return tags.length === 0 ? [] : [{ card_id: card.id, occurred_at: card.occurred_at, direction: card.direction, symbol: card.symbol, tags }]
  })
}
