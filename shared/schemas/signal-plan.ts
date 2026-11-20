import { z } from 'zod'

import { IdSchema } from './primitives.ts'

/**
 * **A #plan made from a shadow signal** (UX-11 item 29, migration 0080, D-1052) — one row per plan, one plan per signal,
 * written once with the plan. The table's own shape; `made_at` in UTC (`…Z`), as the table's CHECK holds.
 */
export const SignalPlanSchema = z.strictObject({
  signal_id: IdSchema,
  card_id: IdSchema,
  account_id: IdSchema,
  made_at: z.string().refine((text) => text.endsWith('Z') && !Number.isNaN(Date.parse(text)), 'a UTC instant'),
})
export type SignalPlan = z.infer<typeof SignalPlanSchema>

/** What the day's list says of a signal a plan was made from. */
export const SignalPlanLinkSchema = SignalPlanSchema.pick({ signal_id: true, card_id: true })
export type SignalPlanLink = z.infer<typeof SignalPlanLinkSchema>
