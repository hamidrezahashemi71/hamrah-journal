import { useState } from 'react'

import type { Card } from '../../../../shared/schemas/card.ts'

/**
 * **Deleting a card, and the moment after** (14e, D-218) — the page's state for the confirmation and the undo strip.
 *
 * Moved out of `MonthPage` when the strip arrived, since that file was two lines under the ~250 rule.
 *
 * The strip is offered for the card just deleted **only while nothing else has happened**: it goes when another
 * dialog opens (`busy`), when the page moves to another account, month or day (`place`), when another delete is
 * asked for, when he dismisses it, or when its own timer ends (`UndoDeleteStrip`). Each is a render-time adjustment
 * rather than an effect, so the strip never flashes on the next screen before an effect clears it.
 */
export interface CardDeletion {
  /** The card whose confirmation is open. */
  deleting: Card | null
  /** The card the strip offers back, or null. */
  justDeleted: Card | null
  /** Moves on every delete and restore — the day's deleted list re-reads on it. */
  version: number
  ask: (card: Card) => void
  cancel: () => void
  deleted: () => void
  restored: () => void
  dismiss: () => void
}

interface CardDeletionOptions {
  /** Where the page is — account, month and day. The strip belongs to the place it was offered in. */
  place: string
  /** Another dialog is open: he has moved on. */
  busy: boolean
  /** Re-read what a delete or a restore changes — the day, the month's counts and balance, the open plans. */
  onWrite: () => void
}

export function useCardDeletion({ place, busy, onWrite }: CardDeletionOptions): CardDeletion {
  const [deleting, setDeleting] = useState<Card | null>(null)
  const [offered, setOffered] = useState<{ card: Card; place: string } | null>(null)
  const [version, setVersion] = useState(0)

  if (offered !== null && (busy || offered.place !== place)) setOffered(null)

  function wrote(): void {
    setVersion((value) => value + 1)
    onWrite()
  }

  return {
    deleting,
    justDeleted: offered?.card ?? null,
    version,
    ask: (card) => {
      setOffered(null)
      setDeleting(card)
    },
    cancel: () => { setDeleting(null) },
    deleted: () => {
      if (deleting !== null) setOffered({ card: deleting, place })
      setDeleting(null)
      wrote()
    },
    restored: () => {
      setOffered(null)
      wrote()
    },
    dismiss: () => { setOffered(null) },
  }
}
