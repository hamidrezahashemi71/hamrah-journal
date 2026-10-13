import { createContext, useContext } from 'react'

import type { ScenarioMember } from '../../../shared/schemas/scenario.ts'

/**
 * **The account's either/or groups, for a plan's card and a plan's form** (PLAN-1): every alternative with what has
 * become of it, and — while a plan is being made from the calculator — the plan the previous calculation was saved as,
 * which the form offers as this one's alternative.
 *
 * A context for `planLinks.ts`'s reason: the list and the dialog between the page and a plan's view and form are each
 * at their length ceiling and name no kind. The month page provides it; with no provider there are no groups.
 */
export interface Scenarios {
  readonly members: readonly ScenarioMember[]
  /**
   * The plan a new one is offered as an alternative to — the one just saved from the calculator, when the next is made
   * from it too. A starting value in the form, never a write: he can clear it before he saves.
   */
  readonly suggested: string | null
}

const NOTHING: Scenarios = { members: [], suggested: null }

export const ScenariosContext = createContext<Scenarios>(NOTHING)

export function useScenarios(): Scenarios {
  return useContext(ScenariosContext)
}
