import { hc } from 'hono/client'

import type { PrepAppType } from '../../../server/http/prep-routes.ts'
import type { DayRoutineRow } from '../../../shared/schemas/day-routine.ts'
import { announced } from '../../app/dayChanged.ts'
import { unwrap } from '../../app/useResource.ts'

/**
 * «تأیید پرپ» — one POST, sent only by his press (never on load, so the day page still sends nothing but GETs), and
 * announced, so the day re-reads and the card shows what the journal stored (PREP-1). The answer is the day's routine
 * row, where the press is kept since SMB7-C (0062, S2) — the flow's structure step sends the same.
 */
const api = hc<PrepAppType>('/api/prep')

export async function confirmPrep(runId: string, accountId: string): Promise<{ confirmed: boolean; routine: DayRoutineRow }> {
  return announced(unwrap<{ confirmed: boolean; routine: DayRoutineRow }>(await api.runs[':id'].confirm.$post({ param: { id: runId }, json: { account_id: accountId } })))
}
