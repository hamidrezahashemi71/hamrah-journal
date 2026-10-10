import { z } from 'zod'

import { IdSchema, IsoInstantSchema } from './primitives.ts'

/**
 * **The live guard's thresholds that are not already on the account** (`account_guard_settings`, migration 0018; 5L-A,
 * HAMRAH_LIVE_ASSISTANT_SPEC §1.6: "every threshold is an account setting he can change").
 *
 * A null switches its rule off. R1's limit and R4's are the account's own `daily_loss_max_bp` and `risk_pct_max_bp`,
 * so one rule never has two numbers. The DDL holds the same ranges by name; this is the row as the code reads it.
 */
const fields = {
  /** R3: an open position with no stop for this long. */
  no_stop_seconds: z.int().min(1).max(3600).nullable(),
  /** R5: a new position this soon after a losing close. */
  revenge_minutes: z.int().min(1).max(1440).nullable(),
  /** R6: more positions opened in a broker day than this. */
  max_trades_per_day: z.int().min(1).max(1000).nullable(),
  /** R7: the hours he allows himself, as minutes of his own day; `from > to` is a window across midnight. */
  allowed_from_minute: z.int().min(0).max(1439).nullable(),
  allowed_to_minute: z.int().min(0).max(1439).nullable(),
  /** R8: drawdown from the account's closed-balance peak, in basis points of that peak. */
  drawdown_max_bp: z.int().min(1).max(10_000).nullable(),
}

interface Hours {
  readonly allowed_from_minute: number | null
  readonly allowed_to_minute: number | null
}

/** Both ends or neither, and never an empty window — `allowed_hours_are_both_or_neither` and `…_are_a_window`. */
const hoursAreAWindow = (hours: Hours): boolean =>
  hours.allowed_from_minute === null ? hours.allowed_to_minute === null : hours.allowed_to_minute !== null && hours.allowed_from_minute !== hours.allowed_to_minute

const HOURS_MESSAGE = 'the allowed hours need both a start and a different end, or neither'

export const GuardSettingsSchema = z.strictObject(fields).refine(hoursAreAWindow, HOURS_MESSAGE)

/** The stored row — what a backup carries. */
export const GuardSettingsRowSchema = z
  .strictObject({ account_id: IdSchema, ...fields, updated_at: IsoInstantSchema })
  .refine(hoursAreAWindow, HOURS_MESSAGE)

export type GuardSettings = z.infer<typeof GuardSettingsSchema>
export type GuardSettingsRow = z.infer<typeof GuardSettingsRowSchema>

/**
 * **His current rules — what an account with no row is guarded by** (spec §3 L-A's defaults). Defined here and nowhere
 * else: migration 0018 seeds nothing. R6 and R7 are off until he sets them.
 */
export const DEFAULT_GUARD_SETTINGS: GuardSettings = {
  no_stop_seconds: 60,
  revenge_minutes: 15,
  max_trades_per_day: null,
  allowed_from_minute: null,
  allowed_to_minute: null,
  drawdown_max_bp: 300,
}
