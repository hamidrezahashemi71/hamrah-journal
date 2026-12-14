import type { CardKindId } from '../../../shared/card-kinds/types.ts'
import { moveRefusal, type MoveRefusal } from '../../../shared/feed-move/rules.ts'

/** What the day's list says of moving: offered, or a filter is on — two rows on screen may hide others between them. */
export type DayMoves = 'offered' | 'filtered'

/** Why this card may not be moved now — the server's own reasons, and the filter's, which only the page can know. */
export type MoveHold = NonNullable<ReturnType<typeof moveRefusal>> | 'FILTERED'
/** Every reason there are words for; `NOT_HIS` has none — a kind never changes, and the page never offers it. */
export type SaidRefusal = Exclude<MoveRefusal, 'NOT_HIS'> | 'FILTERED'

interface DayCard {
  readonly id: string
  readonly kind: CardKindId
  readonly attached_to_card_id: string | null
}

/** The kinds drawn under a card, at any depth, in the day the page holds — loop-safe. The server asks every state and every day. */
function kindsUnder(id: string, day: readonly DayCard[]): CardKindId[] {
  const seen = new Set([id])
  const kinds: CardKindId[] = []
  const walk = (from: string): void => {
    for (const card of day) {
      if (card.attached_to_card_id !== from || seen.has(card.id)) continue
      seen.add(card.id)
      kinds.push(card.kind)
      walk(card.id)
    }
  }
  walk(id)
  return kinds
}

/**
 * **May he move this card now?** (FEED-MOVE-1, D-1184) — null, or why not: the server's own rule (`moveRefusal`) asked of the
 * whole day, whatever a filter leaves of it, and then the filter. The card's own reason comes first: it stands with the filter
 * cleared too. The server is the authority; this only keeps the page from offering what it would refuse.
 */
export function moveHold(card: DayCard, day: readonly DayCard[], moves: DayMoves): MoveHold | null {
  return moveRefusal(card, kindsUnder(card.id, day)) ?? (moves === 'filtered' ? 'FILTERED' : null)
}
