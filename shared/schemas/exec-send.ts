import { z } from 'zod'

import type { CancelTimeChoice } from '../executor/cancel-conditions.ts'
import { DECIMAL } from '../executor/protocol.ts'

/**
 * **What he chose in the send dialog** (UX-10C, D-1016) — one shape for the dialog's read (the preflight's query) and
 * his confirmed send (its body), so the two can never ask different questions. Every value is text, as a query is.
 * Resolved on the server, at the moment of the read or the send (data-integrity-reviewer's minor):
 *
 * - neither `minutes` nor `until`: today's rule, the default;
 * - `minutes`: that many minutes from now;
 * - `until`: an HH:MM on the broker's clock (his Q1) — refused at or before now, never moved to tomorrow;
 * - `cancel_price`: his Bid level, at the plan symbol's digits; none without it.
 */
const MINUTES = /^[1-9]\d{0,3}$/
const BROKER_CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/

const CONDITIONS = {
  minutes: z.string().regex(MINUTES, 'expected whole minutes, 1 to 9999').optional(),
  until: z.string().regex(BROKER_CLOCK, 'expected HH:MM on the broker’s clock').optional(),
  cancel_price: z.string().regex(DECIMAL, 'expected a price, digits and at most one dot').regex(/[1-9]/, 'a level above zero').optional(),
}
const ONE_TIME = { message: 'minutes from now or a clock time, not both', path: ['until'] }
const oneTime = (value: { readonly minutes?: string | undefined; readonly until?: string | undefined }): boolean => value.minutes === undefined || value.until === undefined

export const SendConditionsSchema = z.strictObject(CONDITIONS).refine(oneTime, ONE_TIME)
export type SendConditions = z.infer<typeof SendConditionsSchema>

/**
 * **The plan's two level lines on the chart, as the send dialog's two «روی چارت» ask them** (CHART-1, the plan's §5;
 * D-1135; PLAN-CANCEL-1B items 1–4): its order's price condition (C) and its invalidation (I). Both always: a present
 * object writes both flags, `{ false, false }` included (data-integrity-reviewer's MAJOR 7 on the plan).
 */
export const ChartLevelLinesSchema = z.strictObject({ cancel: z.boolean(), invalidation: z.boolean() })
export type ChartLevelLines = z.infer<typeof ChartLevelLinesSchema>

/**
 * **His confirmed send's body** — his conditions, and `chart_lines` only from the send dialog. **Absent writes nothing**
 * (the replace's second send, and every caller that never sends it); the preflight's query and the replace's body stay
 * `SendConditionsSchema`, which refuses it.
 */
export const SendBodySchema = z.strictObject({ ...CONDITIONS, chart_lines: ChartLevelLinesSchema.optional() }).refine(oneTime, ONE_TIME)
export type SendBody = z.infer<typeof SendBodySchema>

/** «تمدید…»: the plan's new time, on the broker's clock (SCAN-2, D-1268). */
export const ExtendBodySchema = z.strictObject({ until: z.string().regex(BROKER_CLOCK, 'expected HH:MM on the broker’s clock') })

/** The time he chose, as the rules read it. */
export function timeChoiceOf(conditions: SendConditions): CancelTimeChoice {
  if (conditions.minutes !== undefined) return { by: 'minutes', minutes: Number(conditions.minutes) }
  if (conditions.until !== undefined) return { by: 'until', clock: conditions.until }
  return { by: 'rule' }
}
