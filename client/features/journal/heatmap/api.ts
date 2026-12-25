import { hc } from 'hono/client'

import type { StatsAppType } from '../../../../server/http/stats-routes.ts'
import type { DayHeat } from '../../../../shared/schemas/day-heat.ts'
import { unwrap, useResource, type Resource } from '../../../app/useResource.ts'
import type { HeatWindow } from './range.ts'

/** **«نقشهٔ عملکرد»'s one read** (HEATMAP-1, D-1232): the window's days and its sums, read again on every write of the day's bus. */
const stats = hc<StatsAppType>('/api/stats')

export function useDayHeat(accountId: string, { from, to }: HeatWindow): Resource<DayHeat> {
  return useResource(async (signal) => unwrap<DayHeat>(await stats.accounts[':id'].days.$get({ param: { id: accountId }, query: { from, to } }, { init: { signal } })), [accountId, from, to], { refetch: 'on-day-change' })
}
