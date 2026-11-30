import { z } from 'zod'

/**
 * **What he says of a send MetaTrader answered unclearly** (EXEC-SENT-1, D-1105; his ruling of 2026-11-25 14:37) — his two
 * presses: «در متاتریدر نیست», or «در متاتریدر هست» with the order's number as MetaTrader lists it. The body of
 * `POST /api/executor/orders/:id/settle`; strict, and its `said` required: an empty body says nothing.
 */
export const SettleSaidSchema = z.discriminatedUnion('said', [
  z.strictObject({ said: z.literal('NOT_PLACED') }),
  z.strictObject({ said: z.literal('PLACED'), ticket: z.string().regex(/^ORDER:[1-9]\d{0,18}$/, 'expected ORDER: and the order’s number') }),
])
export type SettleSaid = z.infer<typeof SettleSaidSchema>
