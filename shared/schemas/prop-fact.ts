import { z } from 'zod'

import { MinorAmountSchema } from './primitives.ts'

/**
 * **The prop firm's limits of the day — only what was logged** (PROP-1, D-648; v6 of the day's facts, `day-facts.ts`),
 * as `risk` is: the limits from the day's R15 row, else from an R27 / R28 row, and the most open risk and floating loss
 * an R27 / R28 row measured. A figure no alert carried is null, "not measured" — never today's setting, and never a zero.
 */
export const PropFactSchema = z.strictObject({
  open_risk_max_bp: z.int().positive().nullable(),
  floating_loss_max_bp: z.int().positive().nullable(),
  basis: z.enum(['balance_sod', 'equity_now']).nullable(),
  open_risk_peak_minor: MinorAmountSchema.nullable(),
  floating_loss_peak_minor: MinorAmountSchema.nullable(),
})
export type PropFact = z.infer<typeof PropFactSchema>
