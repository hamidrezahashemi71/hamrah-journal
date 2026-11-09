import { hc } from 'hono/client'

import type { PrepAppType } from '../../../server/http/prep-routes.ts'
import type { PrepRunRow } from '../../../shared/schemas/prep.ts'
import { announced } from '../../app/dayChanged.ts'
import { unwrap } from '../../app/useResource.ts'

/**
 * «تأیید پرپ» — one POST, sent only by his press (never on load, so the day page still sends nothing but GETs), and
 * announced, so the day re-reads and the card shows what the journal stored (PREP-1, D-942).
 */
const api = hc<PrepAppType>('/api/prep')

export async function confirmPrep(runId: string, accountId: string): Promise<{ confirmed: boolean; run: PrepRunRow }> {
  return announced(unwrap<{ confirmed: boolean; run: PrepRunRow }>(await api.runs[':id'].confirm.$post({ param: { id: runId }, json: { account_id: accountId } })))
}
