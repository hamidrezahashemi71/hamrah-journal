import type { ReactNode } from 'react'

import type { PlanProposal } from '../../../shared/card-kinds/plan-proposal.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { PlanLinksContext } from '../plan-link/planLinks.ts'
import { DayCardsContext } from './dayCards.ts'
import { NO_SETTLEMENTS, SettlementsContext, type Settlements } from './settlements/settlements.ts'

const NO_CARDS: readonly Card[] = []
const NO_PROPOSALS: readonly PlanProposal[] = []

/**
 * **What the day on screen holds, for the views in the list and for the edit form alike**: what settles its cards
 * (UX-2, D-382), the cards themselves, for a form that offers one of them — a trade's pyramid (5L-B2) — and what a
 * recorded trade's plan is chosen from (5L-B-fix): the proposals and the open plans, each empty until it is read.
 *
 * One provider for the page that holds the day's read, so that page — at its length ceiling — names one thing.
 * Before the day is read there are no cards and nothing settles anything.
 */
export function DayRead({ day, planLinks, children }: {
  day: { readonly cards: readonly Card[]; readonly settlements: Settlements } | null | undefined
  planLinks: { readonly proposals: readonly PlanProposal[] | null; readonly openPlans: readonly Card[] | null; readonly onLinked: () => void }
  children: ReactNode
}) {
  return (
    <SettlementsContext value={day?.settlements ?? NO_SETTLEMENTS}>
      <DayCardsContext value={day?.cards ?? NO_CARDS}>
        <PlanLinksContext value={{ proposals: planLinks.proposals ?? NO_PROPOSALS, openPlans: planLinks.openPlans ?? NO_CARDS, onLinked: planLinks.onLinked }}>
          {children}
        </PlanLinksContext>
      </DayCardsContext>
    </SettlementsContext>
  )
}
