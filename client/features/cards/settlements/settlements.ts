import { createContext, useContext } from 'react'

import type { Card } from '../../../../shared/schemas/card.ts'

/**
 * **The cards that settle each card of the day on screen** (UX-2, D-382) — the day read's `settlements`, keyed by the
 * settled card's id, and holding cards filed on other days too.
 *
 * A context rather than a prop: the card's view and its edit form both read it, and the two files a prop would pass
 * through — `CardList`, which must name no kind, and `CardFormDialog`, at its length ceiling — each stay as they are.
 * The page that holds the day's read provides it; with no provider, nothing settles anything.
 */
export type Settlements = Readonly<Record<string, readonly Card[]>>

/** Hoisted, so "nothing read yet" is one object and not a new context value on every render. */
export const NO_SETTLEMENTS: Settlements = {}
const NO_CARDS: readonly Card[] = []

export const SettlementsContext = createContext<Settlements>(NO_SETTLEMENTS)

/** The live cards that settle this one, first to last. Empty when none do — or when the day has not been read. */
export function useSettlingCards(cardId: string): readonly Card[] {
  return useContext(SettlementsContext)[cardId] ?? NO_CARDS
}
