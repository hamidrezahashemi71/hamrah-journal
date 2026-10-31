import { useEffect } from 'react'

import { useResource, type Resource } from '../../app/useResource.ts'
import type { DayContextsView } from '../../../shared/schemas/day-context.ts'
import { CONTEXT_CHANGED, readDayContexts, readTodayContexts } from './api.ts'

/**
 * **A day's context calls, read again whenever he makes one** — anywhere in the page: the header sets it, and the
 * calculator and the sizing panel size by it. `day` null reads the current day, which only the server can name; no
 * account reads nothing.
 */
export function useDayContext(accountId: string | undefined, day: string | null): Resource<DayContextsView | null> {
  const calls = useResource<DayContextsView | null>(
    (signal) => (accountId === undefined ? Promise.resolve(null) : day === null ? readTodayContexts(accountId, signal) : readDayContexts(accountId, day, signal)),
    [accountId ?? null, day],
    // And on every write the bus announces — the broker's clock measured is what lifts «سنجیده نشده» (UX-7 item 4).
    { refetch: 'on-day-change' },
  )
  const { reload } = calls
  useEffect(() => {
    window.addEventListener(CONTEXT_CHANGED, reload)
    return () => { window.removeEventListener(CONTEXT_CHANGED, reload) }
  }, [reload])
  return calls
}
