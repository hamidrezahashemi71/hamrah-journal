import { hc } from 'hono/client'

import type { LiveAppType } from '../../../server/http/live-routes.ts'

/**
 * **«خواندن دوباره»'s one request** (GUARD-READ-1 G2, D-1148) — a typed client from the route's own type (D-007). The route
 * reads nothing: it asks the guard for a whole read at its next tick and answers the count to wait for (D-1147). Sent only
 * by his press — never on its own, never on a timer.
 */
const live = hc<LiveAppType>('/api/live')

/** The count to wait for — or null: refused (the guard not watching this account), or not sent at all. */
export async function askReadNow(accountId: string): Promise<number | null> {
  try {
    const answer = await live.accounts[':id']['read-now'].$post({ param: { id: accountId } })
    if (answer.status !== 202) return null
    const { asked } = await answer.json()
    return asked
  } catch {
    return null // the journal did not answer: «not read yet», as a refusal
  }
}
