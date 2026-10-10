import { hc } from 'hono/client'

import type { GuardStatus } from '../../../shared/live-guard/status.ts'
import type { AlertEvent } from '../../../shared/schemas/alert-event.ts'
import type { LiveAppType } from '../../../server/http/live-routes.ts'
import { unwrap } from '../../app/useResource.ts'

/**
 * What the live guard fired on a day, and what it is doing now (5L-A). A typed client built from the route's own
 * type, because it is mounted beside the app rather than inside it — D-007's guarantee, kept.
 *
 * **A journal read: it never reaches MetaTrader.** The server's own loop does that; this only reads the rows it wrote.
 */
const live = hc<LiveAppType>('/api/live')

export interface AlertsAnswer {
  alerts: AlertEvent[]
  guard: GuardStatus
}

export async function readAlerts(accountId: string, day: string, signal: AbortSignal): Promise<AlertsAnswer> {
  return unwrap<AlertsAnswer>(await live.accounts[':id'].alerts.$get({ param: { id: accountId }, query: { day } }, { init: { signal } }))
}
