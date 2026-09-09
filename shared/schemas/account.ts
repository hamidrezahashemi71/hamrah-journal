import { z } from 'zod'

import {
  AccountTypeSchema,
  CurrencySchema,
  IdSchema,
  IsoInstantSchema,
  LocalDaySchema,
  MinorAmountSchema,
} from './primitives.ts'

/**
 * The `accounts` row, field for field with SPEC.md §3.
 *
 * Strict: an unknown key fails here just as an unknown column fails at the table. Note what
 * is absent — there is no balance column. The balance is derived from RESULT cards every
 * time (CLAUDE.md rule 2, ARCHITECTURE.md D-003); a column here would mean the model is wrong.
 */
export const AccountSchema = z.strictObject({
  id: IdSchema,
  name: z.string().trim().min(1),
  account_type: AccountTypeSchema,
  broker: z.string().trim().min(1),
  currency: CurrencySchema,
  opened_on: LocalDaySchema,
  initial_balance_minor: MinorAmountSchema,
  created_at: IsoInstantSchema,
  updated_at: IsoInstantSchema,
})

/** What a client may send. The id and the timestamps belong to the server. */
export const CreateAccountInputSchema = AccountSchema.omit({
  id: true,
  created_at: true,
  updated_at: true,
}).extend({
  currency: CurrencySchema.default('USD'),
})

export const UpdateAccountInputSchema = CreateAccountInputSchema.partial()

export type Account = z.infer<typeof AccountSchema>
export type CreateAccountInput = z.infer<typeof CreateAccountInputSchema>
export type UpdateAccountInput = z.infer<typeof UpdateAccountInputSchema>
