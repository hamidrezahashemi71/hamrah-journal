import { createContext, useContext } from 'react'

import type { PlanProposal } from '../../../shared/card-kinds/plan-proposal.ts'
import type { Card } from '../../../shared/schemas/card.ts'

/**
 * **What a trade's plan link is chosen from** (5L-B-fix): the server's proposals, the open plans, and what to re-read
 * once a link is made. Read by the button on a card and by the field in the trade's form.
 *
 * A context for `dayCards.ts`'s reason: the list and the dialog between the page and those two are each at their
 * length ceiling and name no kind. The month page provides it; with no provider nothing is offered.
 */
export interface PlanLinks {
  readonly proposals: readonly PlanProposal[]
  readonly openPlans: readonly Card[]
  readonly onLinked: () => void
}

const NOTHING: PlanLinks = { proposals: [], openPlans: [], onLinked: () => undefined }

export const PlanLinksContext = createContext<PlanLinks>(NOTHING)

export function usePlanLinks(): PlanLinks {
  return useContext(PlanLinksContext)
}
