import { z } from 'zod'

import { IdSchema, IsoInstantSchema } from './primitives.ts'

/**
 * **Whether a fired alert reached his phone** (`alert_pushes`, migration 0019; 5L-A-2, D-394). One row per alert of
 * level 2 or 3; a level-1 alert has none. The DDL holds the same rules by name.
 */
export const PUSH_STATES = ['pending', 'queued', 'sent', 'unsent'] as const
export const PushStateSchema = z.enum(PUSH_STATES)

/**
 * **Why an alert is unsent, when MetaTrader gave no code of its own.** Negative, so none can be mistaken for one of
 * MetaTrader's (4515 … 4518).
 */
export const PUSH_UNSENT = {
  /** The line was not acknowledged before it expired. */
  expired: -1,
  /** The recorder had stopped answering when the alert fired. */
  readerSilent: -2,
  /** No recorder has ever run for this login — an account where expert advisors are forbidden. */
  noReader: -3,
  /** The EA reported a failure and gave no code. */
  refusedWithoutCode: -4,
} as const

interface Facts { readonly state: string; readonly line_id: string | null; readonly error_code: number | null }

/** `push_state_has_its_facts`: a line once queued, a reason once unsent, and neither before. */
const stateHasItsFacts = (push: Facts): boolean =>
  push.state === 'unsent' ? push.error_code !== null : push.error_code === null && (push.line_id === null) === (push.state === 'pending')

export const AlertPushSchema = z
  .strictObject({
    alert_id: IdSchema,
    state: PushStateSchema,
    /** The queue line that carries it; several alerts may share one. */
    line_id: IdSchema.refine((id) => id === id.toLowerCase(), 'a line id is lower case, as the table holds it').nullable(),
    error_code: z.int().refine((code) => (code >= -4 && code <= -1) || code > 0, 'not an error code').nullable(),
    updated_at: IsoInstantSchema,
  })
  .refine(stateHasItsFacts, 'a pending push has no line, a queued or sent one has, and only an unsent one has a reason')

export type PushState = z.infer<typeof PushStateSchema>
export type AlertPush = z.infer<typeof AlertPushSchema>
