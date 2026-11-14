import { z } from 'zod'

import { IdSchema, IsoInstantSchema } from './primitives.ts'

/**
 * **A risk typed afterwards** (migration 0071, PLAYS-1C, D-1002) — for a closed #trade with no R, his PLAY-1A Q1: money
 * he types once, final after a 15-second undo, stored with the moment, and kept apart from every R a recorded stop gives.
 *
 * - **`risk_typed_minor`** — the amount, in the account's minor units, above 0. Watched by the card's history: the
 *   press's one line (his Q2 of 2026-11-14), the undo its own.
 * - **`risk_typed_at`** — the moment he typed it. Present exactly when the amount is; not watched (one line a press).
 *
 * Both are his press, not a card edit: out of the create, the patch and the repository's UPDATE, as «از دست رفت» is
 * (`server/repository/card-risk-typed.ts` is their one writer). On a #trade only.
 */
export const TYPED_RISK_COLUMNS = ['risk_typed_minor', 'risk_typed_at'] as const

/** As the row and a #trade's payload declare them: null on everything written before 0071. */
export const TYPED_RISK_PAYLOAD = {
  risk_typed_minor: z.int().positive().nullable().default(null),
  risk_typed_at: IsoInstantSchema.nullable().default(null),
}

/** `risk_typed_at_goes_with_its_amount`, as a sentence — so a backup holding one without the other is refused whole. */
export function assertTypedRiskIsWhole(row: { risk_typed_minor: number | null; risk_typed_at: string | null }, ctx: z.RefinementCtx): void {
  if ((row.risk_typed_minor === null) !== (row.risk_typed_at === null)) {
    ctx.addIssue({ code: 'custom', path: ['risk_typed_at'], message: 'a typed risk and the moment it was typed are set together, or neither' })
  }
}

/** `POST /api/completion/accounts/:id/typed-risk` — one trade, one amount (in the account's minor units). */
export const TypedRiskInputSchema = z.strictObject({
  card_id: IdSchema,
  risk_minor: z.int().positive(),
})
export type TypedRiskInput = z.infer<typeof TypedRiskInputSchema>

/** What a press or its undo left on the trade: the amount and its moment, both null after an undo. */
export const TypedRiskAnswerSchema = z.strictObject({
  card_id: IdSchema,
  risk_typed_minor: z.int().positive().nullable(),
  risk_typed_at: IsoInstantSchema.nullable(),
})
export type TypedRiskAnswer = z.infer<typeof TypedRiskAnswerSchema>
