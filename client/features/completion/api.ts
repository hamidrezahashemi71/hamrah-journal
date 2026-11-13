import { hc } from 'hono/client'

import type { StatsAppType } from '../../../server/http/stats-routes.ts'
import type { Completion } from '../../../shared/schemas/completion.ts'
import { unwrap } from '../../app/useResource.ts'

/**
 * «تکمیل داده‌ها»'s read (PLAYS-1B item 1, D-996) — a GET, re-read on the range and on every announced write. The press is
 * PLAY-1A's own write (`plays/api.ts` `tagPlays`, with `with_plan`), which announces itself.
 */
const stats = hc<StatsAppType>('/api/stats')

export async function readCompletion(accountId: string, from: string, to: string, signal: AbortSignal): Promise<Completion> {
  return unwrap<Completion>(await stats.accounts[':id'].completion.$get({ param: { id: accountId }, query: { from, to } }, { init: { signal } }))
}
