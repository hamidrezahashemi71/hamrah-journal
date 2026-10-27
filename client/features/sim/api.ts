import { hc } from 'hono/client'

import type { DayReviewAppType } from '../../../server/http/day-review-routes.ts'
import type { SimDayResult } from '../../../shared/sim/result.ts'
import { unwrap } from '../../app/useResource.ts'

/** The played day's result (SIM-3, D-757): the review's own facts, no gate — the SIM journal answers it, his journal 404s. */
const reviews = hc<DayReviewAppType>('/api/day-review')

export async function readSimResult(accountId: string, day: string, signal: AbortSignal): Promise<SimDayResult> {
  return unwrap<SimDayResult>(await reviews.accounts[':id'].days[':day']['sim-result'].$get({ param: { id: accountId, day } }, { init: { signal } }))
}
