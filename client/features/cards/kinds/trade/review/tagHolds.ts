import type { Card } from '../../../../../../shared/schemas/card.ts'

/**
 * **A card a one-press tag is being written to** (SMB7-A, `data-integrity-reviewer`'s m3) — the guard's offer
 * (`MistakeProposals`) and the journal's suggestion (`MistakeSuggestions`) both save `mistake_tags` from the card as it
 * was drawn, so a second press before the day's re-read lands would write the stale list and drop the first tag — and
 * an answered suggestion would never ask again. So a press holds the card at its `updated_at`, and every one-press tag
 * on it waits until the re-read brings the card back changed (a save always moves `updated_at`); a failed save lets go.
 */
export type TagHolds = ReadonlyMap<string, string>

export const NO_HOLDS: TagHolds = new Map()

export const isHeld = (holds: TagHolds, card: Pick<Card, 'id' | 'updated_at'>): boolean => holds.get(card.id) === card.updated_at

export const withHold = (holds: TagHolds, card: Pick<Card, 'id' | 'updated_at'>): TagHolds => new Map(holds).set(card.id, card.updated_at)

export function withoutHold(holds: TagHolds, cardId: string): TagHolds {
  const next = new Map(holds)
  next.delete(cardId)
  return next
}
