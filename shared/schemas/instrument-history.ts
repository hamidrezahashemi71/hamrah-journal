import { z } from 'zod'

import { BrokerAccountNumberSchema, FilledTicketSchema, IdSchema, IsoInstantSchema, SymbolSchema } from './primitives.ts'

/**
 * **A MetaTrader confirmation that a fill replaced** (D-307, migration 0015; keyed to an account's definition by 0027).
 *
 * One row per replaced confirmation: whose terminal's `symbol_info` had agreed, when, and the fill that took its
 * place. It is in a backup from 0027 on, beside the definitions it is about (D-261's gate).
 *
 * `id` is not a UUID on every row: 0027 copied each old row once per account, and a copy's id is the account's id,
 * a colon, and the id it had. Nothing refers to it.
 */
export const ConfirmationHistorySchema = z.strictObject({
  id: z.string().min(1).max(80),
  account_id: IdSchema,
  symbol: SymbolSchema,
  confirmed_login: BrokerAccountNumberSchema,
  confirmed_at: IsoInstantSchema,
  replaced_at: IsoInstantSchema,
  replaced_by_fill_ticket: FilledTicketSchema,
})

export type ConfirmationHistory = z.infer<typeof ConfirmationHistorySchema>
