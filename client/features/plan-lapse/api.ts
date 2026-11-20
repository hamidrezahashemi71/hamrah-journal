import { hc } from 'hono/client'

import type { PlanLapseAppType } from '../../../server/http/plan-lapse-routes.ts'
import { announced } from '../../app/dayChanged.ts'
import { unwrap } from '../../app/useResource.ts'

/**
 * **The holds on a plan's closing by itself** (UX-11A2, item 14 (iv) and the reviewer's M4; D-1037) — `/api/plan-lapse`.
 * The ping is his screen's, answered with nothing, and never re-reads the day; «دستی گذاشتم» and «برداشتن» are journal
 * writes, announced so the card's line follows (DS S4). A refusal comes back as the server's sentence, thrown.
 */
const lapse = hc<PlanLapseAppType>('/api/plan-lapse')

/** The plan is in front of him now. A failed ping is left unsaid: the hold lives a minute, and the next ping comes in 20 s. */
export async function pingLapseHold(cardId: string): Promise<void> {
  await lapse[':id'].hold.$post({ param: { id: cardId } })
}

export async function holdByHand(cardId: string): Promise<void> {
  await announced(unwrap<unknown>(await lapse[':id']['hand-hold'].$post({ param: { id: cardId } })))
}

export async function releaseHandHold(cardId: string): Promise<void> {
  await announced(unwrap<unknown>(await lapse[':id']['hand-hold'].$delete({ param: { id: cardId } })))
}
