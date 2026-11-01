import { hc } from 'hono/client'

import type { EdgeHealthAppType } from '../../../server/http/edge-health-routes.ts'
import type { EdgeHealthView } from '../../../shared/edge-health/view.ts'
import { useResource, unwrap, type Resource } from '../../app/useResource.ts'

/**
 * SIG-C's newest week (D-889) — a read only: nothing on the page can make or change a run; the weekly pass writes it on
 * a weekend or before 09:30, and the header reads it at its next load or day change (scope-warden's cut of a live
 * stamp). Today's tab only: a past day shows no run computed after it.
 */
const edgeHealth = hc<EdgeHealthAppType>('/api/edge-health')

export async function readEdgeHealth(accountId: string, signal: AbortSignal): Promise<EdgeHealthView> {
  return unwrap<EdgeHealthView>(await edgeHealth.accounts[':id'].$get({ param: { id: accountId } }, { init: { signal } }))
}

export function useEdgeHealth(accountId: string, live: boolean): Resource<EdgeHealthView | null> {
  return useResource((signal) => (live ? readEdgeHealth(accountId, signal) : Promise.resolve(null)), [accountId, live ? 1 : 0], { refetch: 'on-day-change' })
}
