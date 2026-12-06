import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

import { IdSchema } from '../../shared/schemas/primitives.ts'
import { SearchQuerySchema, type SearchAnswer } from '../../shared/schemas/search.ts'
import { searchTermsOf } from '../../shared/search/terms.ts'
import { localDay, nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { NO_CUT, searchJournal, type SearchCut } from '../domain/search/search.ts'
import { getAccount } from '../repository/accounts.ts'
import { readSearchSources } from '../repository/search-reads.ts'

/**
 * **One search for the whole journal — the read** (SEARCH-1 commit 2; D-1175). `GET /api/search/accounts/:id?q=…[&day=…]`:
 * the active account's cards and day reviews, every lesson, the open wait-list tasks and the plays, matched by the one
 * rule (`shared/search`). Read-only — it writes nothing — and behind the local-request guard like every `/api` request.
 * An unknown account is 404; an archived one is read, as its day pages are. Nothing calls it yet (commit 3 draws the page).
 *
 * **Under the simulator nothing after the played instant is found** (D6): `until` is `now()` — the played instant there —
 * and its day is computed here, so the domain stays pure. His journal (WORK) has no cut. `cut` says which, from
 * `createApp`'s own instance (`played-instant` in a SIM journal) — so this file imports nothing of the simulator's.
 */
export function searchRoutes({ db, now, cut }: { db: Db; now: () => Date; cut: 'played-instant' | 'none' }) {
  return new Hono().get(
    '/search/accounts/:id',
    zValidator('param', z.strictObject({ id: IdSchema })),
    zValidator('query', SearchQuerySchema),
    (c) => {
      const account = getAccount(db, c.req.valid('param').id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      const { q, day } = c.req.valid('query')
      const played = cut === 'played-instant' ? now() : null
      const until: SearchCut = played === null ? NO_CUT : { until: nowIsoWithOffset(played), untilDay: localDay(played) }
      const answer: SearchAnswer = { q, groups: searchJournal(readSearchSources(db, account.id, day ?? null), searchTermsOf(q), until) }
      return c.json(answer)
    },
  )
}
