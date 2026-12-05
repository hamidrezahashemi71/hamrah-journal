import { hc } from 'hono/client'

import type { StatsAppType } from '../../../server/http/stats-routes.ts'
import type { DayResults } from '../../../shared/schemas/day-results.ts'
import { useResource, unwrap, type Resource } from '../../app/useResource.ts'

/**
 * **«کارنامهٔ روز»'s one read** (DAY-STATS-1 C1's route, D-1155): one day's results, counted by «آمار»'s own functions on a
 * read-only connection. Its money arrives plain: the box veils it (D-1158).
 */
const stats = hc<StatsAppType>('/api/stats')

export async function readDayResults(accountId: string, day: string, signal: AbortSignal): Promise<DayResults> {
  return unwrap<DayResults>(await stats.accounts[':id'].days[':day'].$get({ param: { id: accountId, day } }, { init: { signal } }))
}

/**
 * Read by its host only where it is drawn: `enabled` false reads NOTHING — today while live, a narrow line beside a drawn
 * column. Read again on every write the day bus announces (D-845), so a close's card landing re-reads the day's tally.
 */
export function useDayResults(accountId: string, day: string, enabled: boolean): Resource<DayResults | null> {
  return useResource((signal) => (enabled ? readDayResults(accountId, day, signal) : Promise.resolve(null)), [accountId, day, enabled ? 1 : 0], { refetch: 'on-day-change' })
}
