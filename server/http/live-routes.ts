import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

import type { GuardStatus } from '../../shared/live-guard/status.ts'
import { GuardSettingsSchema } from '../../shared/schemas/guard-settings.ts'
import { LocalDaySchema } from '../../shared/schemas/primitives.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { getAccount } from '../repository/accounts.ts'
import { listAlertsOfDay } from '../repository/alert-events.ts'
import { listPushesOfDay } from '../repository/alert-pushes.ts'
import { getGuardSettings, saveGuardSettings } from '../repository/guard-settings.ts'

/**
 * **What the live guard fired and what it is doing, and its thresholds** (5L-A).
 *
 * **Nothing here reads MetaTrader.** The alerts are rows the guard's own loop wrote, and the status is handed in as a
 * function — so the page may re-read this every few seconds without one request ever reaching the terminal, and this
 * file imports nothing from `server/terminal/` or `server/live/` (D-241's isolation holds).
 *
 * Mounted from `main.ts`, beside the terminal's routes, because the status belongs to the process that runs the loop.
 */
export function liveRoutes({ db, now, status }: { db: Db; now: () => Date; status: () => GuardStatus }) {
  return new Hono()
    /** The alerts of one of his day tabs, oldest first, beside what the guard is doing now. */
    .get('/accounts/:id/alerts', zValidator('query', z.strictObject({ day: LocalDaySchema })), (c) => {
      const id = c.req.param('id')
      if (getAccount(db, id) === null) return c.json({ error: 'not found' } as const, 404)
      const { day } = c.req.valid('query')
      // `pushes`: what became of each level-2 and level-3 alert on its way to his phone (0019). A level-1 alert has none.
      return c.json({ alerts: listAlertsOfDay(db, id, day), pushes: listPushesOfDay(db, id, day), guard: status() })
    })
    .get('/accounts/:id/guard-settings', (c) => {
      const id = c.req.param('id')
      if (getAccount(db, id) === null) return c.json({ error: 'not found' } as const, 404)
      return c.json(getGuardSettings(db, id))
    })
    /** The whole set, every time: a null is "off", so nothing is ever left as it was by being left out. */
    .put('/accounts/:id/guard-settings', zValidator('json', GuardSettingsSchema), (c) => {
      const id = c.req.param('id')
      if (getAccount(db, id) === null) return c.json({ error: 'not found' } as const, 404)
      return c.json(saveGuardSettings(db, id, c.req.valid('json'), nowIsoWithOffset(now())))
    })
}

export const LIVE_PATH = '/api/live'

/** How `main.ts` mounts it; the integration test mounts it the same way. */
export function mountLive(app: Hono, deps: { db: Db; now: () => Date; status: () => GuardStatus }): void {
  app.route(LIVE_PATH, liveRoutes(deps))
}

export type LiveAppType = ReturnType<typeof liveRoutes>
