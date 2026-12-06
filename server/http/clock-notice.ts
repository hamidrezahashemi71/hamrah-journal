import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

import { clockChanges } from '../../shared/clock-history.ts'
import { BrokerClockOffsetSchema } from '../../shared/schemas/broker-clock-offset.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { getAccount } from '../repository/accounts.ts'
import { listOffsets, markNoticed } from '../repository/broker-clock-offsets.ts'
import { accountClockOf } from './account-broker-day.ts'

/**
 * **The one-time notice that the broker's clock moved** (owner's ruling, day 23B-4), mounted at `/api` by `app.ts`.
 *
 * Reads the journal only — the kept measurements (D-347) — and never MetaTrader, so it lives beside the journal's own
 * routes rather than in the terminal sub-app. A change is a measurement whose offset differs from the one before it
 * (`clockChanges`); dismissing it stamps `noticed_at` once, and it is never shown again — a restore keeps the stamp
 * (D-351). Nothing here moves a card: written cards are never re-dated (owner's ruling).
 *
 * The answer also carries the account's broker clock now (`clock`, CLOCK-1 C1, D-1166) — the day's clock draws from it,
 * so it rides here rather than in a route of its own. The changes keep reading every login (the notice is about the
 * account's history); the clock reads its login now (`accountClockOf`).
 */

const DismissSchema = BrokerClockOffsetSchema.pick({ account_id: true, broker_day: true, offset_minutes: true })

export function clockNoticeRoutes({ db, now }: { db: Db; now: () => Date }) {
  return new Hono()
    .get('/accounts/:id/clock-notice', (c) => {
      const id = c.req.param('id')
      const account = getAccount(db, id)
      if (account === null) return c.json({ error: 'not found' } as const, 404)
      return c.json({ changes: clockChanges(listOffsets(db, id)), clock: accountClockOf(db, account) })
    })
    .post('/clock-notice/dismiss', zValidator('json', z.strictObject(DismissSchema.shape)), (c) => {
      const key = c.req.valid('json')
      if (getAccount(db, key.account_id) === null) return c.json({ error: 'not found' } as const, 404)
      return c.json({ dismissed: markNoticed(db, key, nowIsoWithOffset(now())) })
    })
}

export type ClockNoticeAppType = ReturnType<typeof clockNoticeRoutes>
