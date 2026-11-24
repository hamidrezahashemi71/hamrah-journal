import { hc } from 'hono/client'

import type { AfterResultAppType } from '../../../server/http/after-result-routes.ts'
import type { PendingResults } from '../../../shared/schemas/after-result.ts'
import type { EntryTrigger } from '../../../shared/schemas/entry-trigger.ts'
import type { PlanAdherence } from '../../../shared/schemas/trade-review.ts'
import { announced } from '../../app/dayChanged.ts'
import { unwrap } from '../../app/useResource.ts'

/**
 * **The questions after a result, over their own routes** (HOUG-1, D-1024). The read is a GET — the host reads it on
 * every page, and the specs hold every page to GETs on load; the two writes are sent only on his press, and announced,
 * so the day re-reads and the line under the result shows the answer. The mood goes through the day-mood's own write
 * (`setDayMood`, which announces too).
 */
const api = hc<AfterResultAppType>('/api')

export async function readPending(accountId: string, signal: AbortSignal): Promise<PendingResults> {
  return unwrap<PendingResults>(await api['after-result'].accounts[':id'].pending.$get({ param: { id: accountId } }, { init: { signal } }))
}

/** `ALREADY`: the trade held an answer (the form, another tab) — his first stands, and the question is answered all the same. */
export type AnswerOutcome = 'ANSWERED' | 'ALREADY'

/**
 * `together`: the other trades the answer is for — every leg of the trades that closed together (UX-12 item 8, D-1094);
 * the server judges them all first and writes them in one transaction, all or none.
 */
export async function answerAdherence(tradeCardId: string, value: PlanAdherence, together: readonly string[] = []): Promise<AnswerOutcome> {
  return announced((async (): Promise<AnswerOutcome> => {
    const response = await api.cards[':id'].adherence.$post({ param: { id: tradeCardId }, json: { plan_adherence: value, together: [...together] } })
    if (response.status === 409) return 'ALREADY'
    await unwrap(response)
    return 'ANSWERED'
  })())
}

export async function recordEntryTrigger(tradeCardId: string, value: EntryTrigger, together: readonly string[] = []): Promise<AnswerOutcome> {
  return announced((async (): Promise<AnswerOutcome> => {
    const response = await api.cards[':id']['entry-trigger'].$post({ param: { id: tradeCardId }, json: { entry_trigger: value, together: [...together] } })
    if (response.status === 409) return 'ALREADY'
    await unwrap(response)
    return 'ANSWERED'
  })())
}
