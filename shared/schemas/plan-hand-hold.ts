import { z } from 'zod'

import { IdSchema, UtcInstantSchema } from './primitives.ts'

/**
 * **A plan he placed by hand in MetaTrader, held open** (UX-11A2, item 14's hold for data-integrity-reviewer's M4 on
 * D-1030; his answer of 2026-11-19: hold only; migration 0078). One press «دستی گذاشتم» on an open plan keeps the lapse
 * rule from closing it to its broker day's end, so the hand-placed order's fill can still be recorded from it; another,
 * «برداشتن», releases it — and the lapse clock of a plan never sent restarts from that release (his last act).
 *
 * One row per plan, kept after a release: `released_at` null while held. Each rule here the table holds too (D-087).
 */
export const PlanHandHoldSchema = z
  .strictObject({
    card_id: IdSchema,
    account_id: IdSchema,
    held_at: UtcInstantSchema,
    released_at: UtcInstantSchema.nullable().default(null),
  })
  // `hand_hold_released_after_held`
  .refine((row) => row.released_at === null || Date.parse(row.released_at) >= Date.parse(row.held_at), {
    message: 'a hold is released at or after it was made', path: ['released_at'],
  })
export type PlanHandHold = z.infer<typeof PlanHandHoldSchema>

/** Held now: a row with no release. */
export const isHeldByHand = (row: Pick<PlanHandHold, 'released_at'> | null | undefined): boolean => row?.released_at === null
