import type { PlanProposal } from '../../../shared/card-kinds/plan-proposal.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { api } from '../../app/rpc.ts'
import { unwrap } from '../../app/useResource.ts'
import { announced } from '../../app/dayChanged.ts'

/**
 * A trade's plan, set once after the card was written (5L-B-fix). The proposals are derived by the server on every
 * read, like the open plans; a refusal of the link comes back as the server's own sentence, thrown, for the control.
 */
export async function readPlanProposals(accountId: string, signal: AbortSignal): Promise<PlanProposal[]> {
  return unwrap<PlanProposal[]>(
    await api.api.accounts[':id']['plan-proposals'].$get({ param: { id: accountId } }, { init: { signal } }),
  )
}

export async function linkToPlan(cardId: string, planId: string): Promise<Card> {
  return announced(unwrap<Card>(await api.api.cards[':id']['plan-link'].$post({ param: { id: cardId }, json: { plan_id: planId } })))
}
