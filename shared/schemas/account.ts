import { z } from 'zod'

import {
  AccountTypeSchema,
  CurrencySchema,
  DailyLossMaxBpSchema,
  IdSchema,
  IsoInstantSchema,
  LocalDaySchema,
  MinorAmountSchema,
  RiskPctMaxBpSchema,
  RrMinHundredthsSchema,
} from './primitives.ts'

/**
 * The fields a person sets on an account — **with no defaults in them**, and that is load-bearing.
 *
 * Zod 4 applies a field's `.default()` even inside `.partial()`. When the update schema was derived from
 * the create schema, a `PATCH` naming only `name` came back with `currency: 'USD'` filled in and wrote
 * it — harmless while every account was USD, and a silent reset of both thresholds the moment 0005 gave
 * them a default of null. Found on 11e (D-139). So the defaults live only on the two schemas that mean
 * "absent is this value": the row (an older backup has no threshold keys) and the create input.
 */
const AccountFieldsSchema = z.strictObject({
  name: z.string().trim().min(1),
  account_type: AccountTypeSchema,
  broker: z.string().trim().min(1),
  currency: CurrencySchema,
  opened_on: LocalDaySchema,
  initial_balance_minor: MinorAmountSchema,
  /**
   * The most one position may risk, in basis points of the balance it was sized against — `100` is
   * 1.00%. `null` is no ceiling, so no warning (D-138).
   */
  risk_pct_max_bp: RiskPctMaxBpSchema.nullable(),
  /** The least R:R he takes, in hundredths — `200` is 2.00. `null` is no floor, so no warning. */
  rr_min_hundredths: RrMinHundredthsSchema.nullable(),
  /**
   * The most a day may lose, in basis points of the balance that day started from — `300` is 3.00%. `null` is no
   * limit, so no warning (D-205).
   */
  daily_loss_max_bp: DailyLossMaxBpSchema.nullable(),
})

/** Absent means "no threshold": a backup written before migration 0005 (or 0006) has no such keys. */
const THRESHOLD_DEFAULTS = {
  risk_pct_max_bp: RiskPctMaxBpSchema.nullable().default(null),
  rr_min_hundredths: RrMinHundredthsSchema.nullable().default(null),
  daily_loss_max_bp: DailyLossMaxBpSchema.nullable().default(null),
}

/**
 * The `accounts` row, field for field with SPEC.md §3 and migrations 0005 and 0006.
 *
 * Strict: an unknown key fails here just as an unknown column fails at the table. Note what
 * is absent — there is no balance column. The balance is derived from RESULT cards every
 * time (CLAUDE.md rule 2, ARCHITECTURE.md D-003); a column here would mean the model is wrong.
 * The thresholds are not derived: they are rules he chose, so they are recorded.
 */
export const AccountSchema = AccountFieldsSchema.extend({
  id: IdSchema,
  ...THRESHOLD_DEFAULTS,
  created_at: IsoInstantSchema,
  updated_at: IsoInstantSchema,
})

/** What a client may send. The id and the timestamps belong to the server. */
export const CreateAccountInputSchema = AccountFieldsSchema.extend({
  currency: CurrencySchema.default('USD'),
  ...THRESHOLD_DEFAULTS,
})

/** Only what was sent. Built from the default-free fields, never from the create input — see above. */
export const UpdateAccountInputSchema = AccountFieldsSchema.partial()

export type Account = z.infer<typeof AccountSchema>
export type CreateAccountInput = z.infer<typeof CreateAccountInputSchema>
export type UpdateAccountInput = z.infer<typeof UpdateAccountInputSchema>
