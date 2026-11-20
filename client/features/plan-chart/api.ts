import { hc } from 'hono/client'

import type { PlanChartAppType } from '../../../server/http/plan-chart-routes.ts'
import type { PlanChartSettings } from '../../../shared/schemas/plan-chart-settings.ts'
import { unwrap } from '../../app/useResource.ts'

/** «پلن تازه روی چارت نشان داده شود» (UX-11 item 28, D-1051) — this machine's switch, read and saved whole. */
const planChart = hc<PlanChartAppType>('/api/plan-chart')

export async function readPlanChartSettings(signal: AbortSignal): Promise<PlanChartSettings> {
  return unwrap<PlanChartSettings>(await planChart.settings.$get(undefined, { init: { signal } }))
}

export async function savePlanChartSettings(settings: PlanChartSettings): Promise<PlanChartSettings> {
  return unwrap<PlanChartSettings>(await planChart.settings.$put({ json: settings }))
}
