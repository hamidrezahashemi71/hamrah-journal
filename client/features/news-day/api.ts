import { hc } from 'hono/client'

import type { NewsDay } from '../../../shared/news/news-days.ts'
import type { NewsDaysAppType } from '../../../server/http/news-day-routes.ts'
import { unwrap } from '../../app/useResource.ts'

/** Which days are news days (WRAP-2 item 2, D-565): read off the recorder's calendar by the server. Nothing is written. */
const routes = hc<NewsDaysAppType>('/api/news-days')

export async function readNewsDays(accountId: string, from: string, to: string, signal: AbortSignal): Promise<Record<string, NewsDay>> {
  return (await unwrap<{ days: Record<string, NewsDay> }>(await routes[':id'].$get({ param: { id: accountId }, query: { from, to } }, { init: { signal } }))).days
}
