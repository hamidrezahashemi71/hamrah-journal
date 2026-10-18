import { z } from 'zod'

import { RULE_IDS } from '../live-guard/facts.ts'
import { IdSchema, IsoInstantSchema, LocalDaySchema } from './primitives.ts'
import { AlertRuleIdSchema } from './alert-event.ts'

/**
 * **What reaches Telegram, and how often** (FIELD-1C, owner's brief of 2026-10-18; D-584…D-586).
 *
 * - `telegram_prefs` (migration 0035): which rules are never sent, and the dedupe window. The bot token is not here
 *   (`data/secrets/`, D-553), so this row is backed up like any other.
 * - `telegram_mutes_today`: «ساکت کردن امروز», one rule for one subject for one broker day.
 * - `telegram_skips`: an alert that was not sent, and why — counted on the day view's collapsed line.
 *
 * Only the Telegram send is skipped: the alert is stored, shown, toasted and pushed exactly as before.
 */

export const RuleIdSchema = z.enum(RULE_IDS)

/** His default (the brief): the same alert at most once in 30 minutes. 0 sends every one. */
export const DEFAULT_REPEAT_MINUTES = 30
export const RepeatMinutesSchema = z.int().min(0).max(1440)

export const TelegramPrefsInputSchema = z.strictObject({
  muted_rules: z.array(RuleIdSchema).max(RULE_IDS.length).refine((rules) => new Set(rules).size === rules.length, 'each rule once'),
  repeat_minutes: RepeatMinutesSchema,
})

export const TelegramPrefsSchema = TelegramPrefsInputSchema.extend({ updated_at: IsoInstantSchema.nullable() })

export const DEFAULT_TELEGRAM_PREFS: TelegramPrefs = { muted_rules: [], repeat_minutes: DEFAULT_REPEAT_MINUTES, updated_at: null }

/** The row as a backup carries it: the one row, its array as an array. */
export const TelegramPrefsRowSchema = TelegramPrefsInputSchema.extend({ id: z.literal(1), updated_at: IsoInstantSchema })

export const TelegramSkipReasonSchema = z.enum(['muted', 'muted-today', 'repeat'])

export const TelegramSkipSchema = z.strictObject({
  alert_id: IdSchema,
  reason: TelegramSkipReasonSchema,
  skipped_at: IsoInstantSchema,
})

export const TelegramMuteSchema = z.strictObject({
  account_id: IdSchema,
  broker_day: LocalDaySchema,
  rule: AlertRuleIdSchema,
  subject: z.string().max(200),
  muted_at: IsoInstantSchema,
})

/**
 * What the day view is told: which of its lines are muted — each with its broker day, since a local day can hold two
 * and a mute counts for its own alone (`data-integrity-reviewer`): a line is muted when all three match.
 */
export const MutedTodaySchema = z.strictObject({ broker_day: LocalDaySchema, rule: AlertRuleIdSchema, subject: z.string().max(200) })

export type TelegramPrefsInput = z.infer<typeof TelegramPrefsInputSchema>
export type TelegramPrefs = z.infer<typeof TelegramPrefsSchema>
export type TelegramPrefsRow = z.infer<typeof TelegramPrefsRowSchema>
export type TelegramSkipReason = z.infer<typeof TelegramSkipReasonSchema>
export type TelegramSkip = z.infer<typeof TelegramSkipSchema>
export type TelegramMute = z.infer<typeof TelegramMuteSchema>
export type MutedToday = z.infer<typeof MutedTodaySchema>
