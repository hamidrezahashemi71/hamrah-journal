import { createContext, useContext } from 'react'

import type { CardSeed } from '../cards/kinds/types.ts'

/**
 * **«پلن» beside an open #trade's next add** (FIELD-1B item 3, D-581): the calculator's own path into a seeded #plan
 * (`usePlanFromCalculator.start`, PLAN-1) — not a second one. The page that composes cards provides it; with no
 * provider, or while no plan can be made, there is no link. Opening the form writes nothing: the save is his.
 */
export const PlanFromCardContext = createContext<((seed: CardSeed) => void) | undefined>(undefined)

export function usePlanFromCard(): ((seed: CardSeed) => void) | undefined {
  return useContext(PlanFromCardContext)
}
