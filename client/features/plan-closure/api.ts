import type { PlanClosure } from '../../../shared/schemas/plan-closure.ts'
import { api } from '../../app/rpc.ts'
import { unwrap } from '../../app/useResource.ts'
import { announceDayChanged, announced } from '../../app/dayChanged.ts'

/**
 * "I withdrew this plan" and its undo (day 23B-5, spec §6, D-359). A refusal — the plan holds an order, is already
 * closed, or the broker closed it — comes back as the server's own sentence, thrown, for the control to show.
 */
export async function withdrawPlan(cardId: string): Promise<PlanClosure> {
  return announced(unwrap<PlanClosure>(await api.api.cards[':id'].withdrawal.$post({ param: { id: cardId } })))
}

/** «منقضی شد» (UX-11A1 items 1 + 8): its time ran out, by his word — refused where a withdrawal is, in the server's words. */
export async function expirePlan(cardId: string): Promise<PlanClosure> {
  return announced(unwrap<PlanClosure>(await api.api.cards[':id'].expiry.$post({ param: { id: cardId } })))
}

/** "Reopen": any closure without evidence — withdrawn, expired, or closed by itself (UX-11A1); never the broker's. */
export async function reopenPlan(cardId: string): Promise<void> {
  const response = await api.api.cards[':id'].withdrawal.$delete({ param: { id: cardId } })
  if (!response.ok) await unwrap<never>(response)
  announceDayChanged()
}
