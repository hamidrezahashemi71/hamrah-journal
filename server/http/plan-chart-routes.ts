import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'

import { PlanChartSettingsSchema } from '../../shared/schemas/plan-chart-settings.ts'
import type { PlanChartStore } from '../plan-chart/settings-store.ts'

/** Where Settings reads and saves «پلن تازه روی چارت نشان داده شود» (UX-11 item 28, D-1051). */
export const PLAN_CHART_PATH = '/api/plan-chart'

/** The switch's file, read and written whole — this machine's preference, not journal data (`settings-store.ts`). */
export function planChartRoutes(store: PlanChartStore) {
  return new Hono()
    .get('/settings', (c) => c.json(store.read()))
    .put('/settings', zValidator('json', PlanChartSettingsSchema), (c) => {
      store.write(c.req.valid('json'))
      return c.json(store.read())
    })
}

export type PlanChartAppType = ReturnType<typeof planChartRoutes>
