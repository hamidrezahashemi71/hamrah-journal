import { z } from 'zod'

/** «نمایش روی چارت» pressed on a #plan: the mark he wants now (PLAN-LINES-1, D-961). As ★'s input, a boolean. */
export const ShowOnChartInputSchema = z.strictObject({ show_on_chart: z.boolean() })
