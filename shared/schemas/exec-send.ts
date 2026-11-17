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

export const SendConditionsSchema = z
  .strictObject({
    minutes: z.string().regex(MINUTES, 'expected whole minutes, 1 to 9999').optional(),
    until: z.string().regex(BROKER_CLOCK, 'expected HH:MM on the broker’s clock').optional(),
    cancel_price: z.string().regex(DECIMAL, 'expected a price, digits and at most one dot').regex(/[1-9]/, 'a level above zero').optional(),
  })
  .refine((value) => value.minutes === undefined || value.until === undefined, { message: 'minutes from now or a clock time, not both', path: ['until'] })
export type SendConditions = z.infer<typeof SendConditionsSchema>

/** The time he chose, as the rules read it. */
export function timeChoiceOf(conditions: SendConditions): CancelTimeChoice {
  if (conditions.minutes !== undefined) return { by: 'minutes', minutes: Number(conditions.minutes) }
  if (conditions.until !== undefined) return { by: 'until', clock: conditions.until }
  return { by: 'rule' }
}
