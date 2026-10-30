import { hc } from 'hono/client'

import type { ChecklistAnswer, ChecklistAppType } from '../../../../server/http/terminal-checklist.ts'
import { unwrap } from '../../../app/useResource.ts'

/**
 * «آیا همه‌چیز وصل است؟»'s read and its one write (TERM-1 item 3) — typed from the route's own type (D-007). Read
 * when the page opens and on «خواندن دوباره»; never on a timer.
 */
const checklist = hc<ChecklistAppType>('/api/checklist')

export async function readChecklist(accountId: string | null, signal: AbortSignal): Promise<ChecklistAnswer> {
  return unwrap<ChecklistAnswer>(await checklist.index.$get({ query: accountId === null ? {} : { account: accountId } }, { init: { signal } }))
}

/** «بله» to «با معاملهٔ بعدی دوباره بسنجم؟». Throws when it did not land, so the page can say so. */
export async function setAsideDeal(accountId: string, ticket: string): Promise<void> {
  const response = await checklist['set-aside'].$post({ json: { account: accountId, ticket } })
  if (!response.ok) throw new Error(`Request failed (${String(response.status)})`)
}
