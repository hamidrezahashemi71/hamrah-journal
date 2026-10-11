import { z } from 'zod'

import {
  AccountTypeSchema,
  BrokerAccountNumberSchema,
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
  /**
   * **The broker account this journal account IS** — `null` until it is bound (D-244, migration 0008).
   *
   * A field a person sets, so it lives here: the account form is D-244's escape hatch, for a deliberate
   * change of broker. The day sync also writes it once, by `PATCH`, the first time it reads a terminal for
   * an unbound account — after asking, never silently.
   */
  mt5_account_number: BrokerAccountNumberSchema.nullable(),
})

/**
 * Absent means "not set": a backup written before migration 0005 (or 0006, or 0008) has no such key.
 *
 * These live only on the two schemas that mean *absent is this value* — the row and the create input —
 * never on the update input, which is D-139's lesson: Zod 4 applies a `.default()` inside `.partial()`
 * too, so a `PATCH` naming only `name` would come back with these filled in and write them.
 */
const DEFAULTS_FOR_COLUMNS_ADDED_LATER = {
  risk_pct_max_bp: RiskPctMaxBpSchema.nullable().default(null),
  rr_min_hundredths: RrMinHundredthsSchema.nullable().default(null),
  daily_loss_max_bp: DailyLossMaxBpSchema.nullable().default(null),
  mt5_account_number: BrokerAccountNumberSchema.nullable().default(null),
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
  ...DEFAULTS_FOR_COLUMNS_ADDED_LATER,
  /**
   * **When he archived it, or null** (UX-1 item 4, migration 0016, D-366). Not a field a person types, so on neither
   * input schema: it is set and cleared only by the archive routes. Defaulted, so a backup from before 0016 restores
   * every account as not archived (D-086).
   */
  archived_at: IsoInstantSchema.nullable().default(null),
  created_at: IsoInstantSchema,
  updated_at: IsoInstantSchema,
})

/** What a client may send. The id and the timestamps belong to the server. */
export const CreateAccountInputSchema = AccountFieldsSchema.extend({
  currency: CurrencySchema.default('USD'),
  ...DEFAULTS_FOR_COLUMNS_ADDED_LATER,
})

/** Only what was sent. Built from the default-free fields, never from the create input — see above. */
export const UpdateAccountInputSchema = AccountFieldsSchema.partial()

/**
 * **An account as the accounts list answers it: with its balance now** (day 23B-1d). Not a column — computed by the
 * server on every read through the one balance path (`server/http/account-balance.ts`), so the list and the month
 * header cannot disagree. Never sent back: no input schema carries it.
 */
export const AccountWithBalanceSchema = AccountSchema.extend({ balance_minor: z.int() })

export type Account = z.infer<typeof AccountSchema>
export type AccountWithBalance = z.infer<typeof AccountWithBalanceSchema>
export type CreateAccountInput = z.infer<typeof CreateAccountInputSchema>
export type UpdateAccountInput = z.infer<typeof UpdateAccountInputSchema>
