import { createContext, useContext } from 'react'

import type { Card } from '../../../shared/schemas/card.ts'

/**
 * **The cards of the day on screen**, for a form that offers one of them — a `#trade`'s form names the pyramid it is a
 * leg of by another trade of the day (5L-B2).
 *
 * A context for `settlements.ts`'s reason: the form that reads it sits behind `CardFormDialog`, which is at its length
 * ceiling and must name no kind. The page that holds the day's read provides it; with no provider there are none.
 */
const NO_CARDS: readonly Card[] = []

export const DayCardsContext = createContext<readonly Card[]>(NO_CARDS)

export function useDayCards(): readonly Card[] {
  return useContext(DayCardsContext)
}
