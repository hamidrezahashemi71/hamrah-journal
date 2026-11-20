import { z } from 'zod'

/**
 * **«پلن تازه روی چارت نشان داده شود»** (UX-11 item 28, D-1051) — whether a plan is on the chart from its first save. One
 * switch for the journal (his ruling 15:28, "all plans are alike": every maker of a plan follows it, none keeps a rule of
 * its own). It acts once, at the first save; it never switches a plan that exists, and an edit never touches the mark.
 * On as shipped.
 */
export const PlanChartSettingsSchema = z.strictObject({
  new_plan_on_chart: z.boolean(),
})
export type PlanChartSettings = z.infer<typeof PlanChartSettingsSchema>

export const DEFAULT_PLAN_CHART_SETTINGS: PlanChartSettings = { new_plan_on_chart: true }
