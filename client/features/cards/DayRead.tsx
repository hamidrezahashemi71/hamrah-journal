import type { ReactNode } from 'react'

import type { Card } from '../../../shared/schemas/card.ts'
import { DayCardsContext } from './dayCards.ts'
import { NO_SETTLEMENTS, SettlementsContext, type Settlements } from './settlements/settlements.ts'

const NO_CARDS: readonly Card[] = []

/**
 * **What the day on screen holds, for the views in the list and for the edit form alike**: what settles its cards
 * (UX-2, D-382), and the cards themselves, for a form that offers one of them — a trade's pyramid (5L-B2).
 *
 * One provider for the page that holds the day's read, so that page — at its length ceiling — names one thing.
 * Before the day is read there are no cards and nothing settles anything.
 */
export function DayRead({ day, children }: {
  day: { readonly cards: readonly Card[]; readonly settlements: Settlements } | null | undefined
  children: ReactNode
}) {
  return (
    <SettlementsContext value={day?.settlements ?? NO_SETTLEMENTS}>
      <DayCardsContext value={day?.cards ?? NO_CARDS}>{children}</DayCardsContext>
    </SettlementsContext>
  )
}
