import { z } from 'zod'

import { MinorAmountSchema } from './primitives.ts'

/**
 * **The prop firm's own ceilings of the day — only what was logged** (PROP-2, D-676; v8 of the day's facts,
 * `day-facts.ts`), as PROP-1's `prop-fact.ts` is: the limits and their bases from the day's R15 row, else from an R30 /
 * R31 row; the most an R30 / R31 row measured of each drawdown; and the first of them to reach `breach`. A figure no
 * alert carried is null, "not measured" — never today's setting, never a zero, and never recomputed (no equity is kept).
 */
export const CeilingFactSchema = z.strictObject({
  daily_dd_max_bp: z.int().positive().nullable(),
  daily_basis: z.enum(['equity_sod', 'balance_sod']).nullable(),
  daily_peak_minor: MinorAmountSchema.nullable(),
  total_dd_max_bp: z.int().positive().nullable(),
  total_mode: z.enum(['static', 'trailing']).nullable(),
  total_peak_minor: MinorAmountSchema.nullable(),
  breach: z.enum(['R30', 'R31']).nullable(),
})
export type CeilingFact = z.infer<typeof CeilingFactSchema>
