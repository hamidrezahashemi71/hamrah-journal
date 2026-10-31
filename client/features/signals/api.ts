import { hc } from 'hono/client'

import type { SignalAppType } from '../../../server/http/signal-routes.ts'
import type { SignalsDayView } from '../../../shared/schemas/signal.ts'
import { useResource, unwrap, type Resource } from '../../app/useResource.ts'

/**
 * SIG-A's shadow signals (D-856) — a read only: nothing on the page can make, change or send a signal. Read again on
 * every change the day bus announces, which the live status's `signals_at` raises when the pass keeps one (S4).
 *
 * **Read by the day, not by the box**: `DaySideColumn` holds it at every width, so the side column asks for nothing of
 * its own when it is drawn (`position-feed.spec.ts`, "the same requests with the box as without"). Today only.
 */
const signals = hc<SignalAppType>('/api/signals')

export async function readSignals(accountId: string, day: string, signal: AbortSignal): Promise<SignalsDayView> {
  return unwrap<SignalsDayView>(await signals.accounts[':id'].days[':day'].$get({ param: { id: accountId, day } }, { init: { signal } }))
}

export function useSignals(accountId: string, day: string, live: boolean): Resource<SignalsDayView | null> {
  return useResource((signal) => (live ? readSignals(accountId, day, signal) : Promise.resolve(null)), [accountId, day, live ? 1 : 0], { refetch: 'on-day-change' })
}
